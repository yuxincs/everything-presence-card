import { normalizeConfig } from "./config.ts";
import { discover, type Signal } from "./discovery.ts";
import { action, coordinateValue, errorMessage, esc, eventValue, iconButton } from "./dom.ts";
import { EverythingPresenceCardEditor } from "./editor.ts";
import { midpoint, NATIVE_LIMIT } from "./geometry.ts";
import { available, settingService } from "./home-assistant.ts";
import icon from "./icon.svg" with { type: "text" };
import { radarMap, radarPlot, type MapMode } from "./radar.ts";
import { styles } from "./styles.ts";
import { TargetTrails } from "./trails.ts";
import type {
  CardConfig,
  HomeAssistant,
  Point,
  PointSelection,
  ServiceCall,
  Zone,
} from "./types.ts";
import { beginGesture, type Gesture } from "./zone-gestures.ts";
import { syncZone, zoneControls, type Draft, type ZoneView } from "./zones.ts";

// Keep the original standalone module's named exports.
export { normalizeConfig } from "./config.ts";
export {
  decodePolygon,
  encodePolygon,
  mapProjection,
  nativePolygonSlot,
  parsePolygon,
  radarArc,
  targetCoverage,
  validatePolygon,
} from "./geometry.ts";
export { settingService } from "./home-assistant.ts";

declare global {
  interface HTMLElementTagNameMap {
    "everything-presence-card": EverythingPresenceCard;
    "everything-presence-card-editor": EverythingPresenceCardEditor;
  }

  interface HTMLElementEventMap {
    "hass-more-info": CustomEvent<{ entityId: string }>;
    "config-changed": CustomEvent<{ config: CardConfig }>;
  }

  interface Window {
    customCards?: { type: string; name: string; description?: string; preview?: boolean }[];
  }
}

const presenceLabels: Record<string, string> = {
  on: "Detected",
  off: "Clear",
  unknown: "Unknown",
  unavailable: "Unavailable",
  disabled: "Disabled",
};

// A target can switch between an active sensor and its X/Y sensors.
function detailId(signal: Signal) {
  return "slot" in signal && typeof signal.slot === "number"
    ? `target-${signal.slot}`
    : "occupancy";
}

function signalRow(signal: Signal): string {
  const { entity, name, shortName, sources } = signal;
  const label = esc(shortName ?? name);
  const group = !!sources?.length;
  const reading = `<button data-more="${esc(entity)}" aria-label="${esc(name)}">
    ${group ? "" : `<span>${label}</span>`}<span class="state"></span>${group ? "" : "<small></small>"}
  </button>`;
  if (!group) return reading;
  const id = detailId(signal);
  return `<div class="signal-group">
    <button data-action="sources" aria-controls="${id}" aria-expanded="false"
      aria-label="${label} details">${label}</button>
    ${reading}<small></small>
  </div><div id="${id}" class="sources" hidden>${sources.map(signalRow).join("")}</div>`;
}

export class EverythingPresenceCard extends HTMLElement {
  private readonly root = this.attachShadow({ mode: "open" });
  private readonly drafts = new Map<Zone, Draft>();
  private readonly trails = new TargetTrails();
  private readonly rendered = new Map<string, string>();
  private config = normalizeConfig({});
  private entities = discover(this.config);
  private map = radarMap(this.entities, {});
  private readonly zones: Zone[] = [];
  private ha?: HomeAssistant;

  private selected = 0;
  private current: ZoneView | undefined;
  private mode: MapMode = "view";
  private zonesOpen = false;
  private coordinatesOpen = false;
  private readonly expanded = new Set<string>();
  private panelRevision = 0;
  private applied = false;
  private drag: Gesture | undefined;
  private selection: PointSelection | undefined;
  private snap = false;
  private exported = "";
  private pending = false;
  private error = "";

  constructor() {
    super();
    this.root.innerHTML = `<style>${styles}</style><ha-card>
      <header id="header" class="card-header"></header>
      <div class="card-content">
        <div id="plot"></div>
        <aside id="signals" aria-label="Presence detection signals" hidden></aside>
        <div id="tools"></div>
        <div id="fields"></div>
        <div id="exports"></div>
        <div id="message"></div>
      </div>
      <div id="actions" class="card-actions"></div>
    </ha-card>`;
    this.root.addEventListener("click", (event) => this.handleClick(event));
    this.root.addEventListener("input", (event) => this.handleInput(event));
    this.root.addEventListener("change", ({ target }) => {
      if (!this.pending && target instanceof HTMLSelectElement)
        this.selectZone(Number(target.value));
    });
    const plot = this.root.getElementById("plot")!;
    plot.addEventListener("pointerdown", (event) => {
      if (this.pending || this.drag || !this.current || this.mode === "view") return;
      const { points, draft } = this.current;
      if (draft?.clear || draft?.awaiting !== undefined) return;
      this.drag = beginGesture(
        event,
        this.mode,
        points,
        this.map.bounds,
        this.snap,
        this.selection,
      );
      const field = this.root.activeElement;
      if (this.drag && field instanceof HTMLElement && field.matches("[data-coordinate]"))
        field.blur();
    });
    plot.addEventListener("pointermove", (event) => this.drag?.move(event));
    plot.addEventListener("pointerup", (event) => this.endGesture(event));
    plot.addEventListener("pointercancel", (event) => this.endGesture(event));
    plot.addEventListener("lostpointercapture", (event) => this.endGesture(event));
  }

  static getConfigElement() {
    return document.createElement("everything-presence-card-editor");
  }

  static getStubConfig(): CardConfig {
    return {};
  }

  disconnectedCallback() {
    this.trails.clear();
    this.drag = undefined;
    this.rendered.delete("plot");
    this.render();
  }

  getCardSize() {
    return 7;
  }

  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  setConfig(config: CardConfig) {
    const previous = this.config;
    this.config = normalizeConfig(config);
    if (
      previous.device_id === this.config.device_id &&
      previous.entity_prefix === this.config.entity_prefix
    ) {
      this.refreshEntities();
      this.render();
      return;
    }
    this.zones.length = 0;
    this.zonesOpen = false;
    this.snap = false;
    this.drafts.clear();
    this.trails.clear();
    void this.restorePanels();
    this.refreshEntities();
    this.selectZone(0);
  }

  private get states() {
    return this.entities.states;
  }

  set hass(hass: HomeAssistant) {
    const previous = this.entities;
    const userChanged = this.ha?.user?.id !== hass.user?.id;
    const loadPanels = userChanged || (!this.ha?.callWS && !!hass.callWS);
    const sameRegistry =
      this.config.device_id &&
      this.ha &&
      this.ha.entities === hass.entities &&
      this.ha.devices === hass.devices;
    this.ha = hass;
    if (loadPanels) void this.restorePanels();
    // Unrelated state updates are common. Only re-scan the full entity registry
    // when its membership changes.
    if (
      !loadPanels &&
      sameRegistry &&
      previous.ids.every((id) => previous.states[id] === hass.states[id])
    )
      return;
    this.refreshEntities(sameRegistry ? previous.ids : undefined);
    if (this.drag || this.pending || this.root.activeElement?.matches("textarea")) return;
    // Preserve the displayed source until a focused field has a draft.
    if (this.root.activeElement?.matches("[data-coordinate]") && !this.current?.draft) return;

    const { ids } = this.entities;
    if (
      !loadPanels &&
      !this.config.device_id &&
      previous.title === this.entities.title &&
      previous.ids.length === ids.length &&
      ids.every((id) => previous.states[id] === this.states[id])
    )
      return;
    this.render();
  }

  private refreshEntities(memberIds?: string[]) {
    this.entities = discover(this.config, this.ha, memberIds);
    this.trails.update(this.entities.targets);
    // An entity rename should replace its old menu entry. Never move a draft to
    // another entity, even if the replacement has the same zone number.
    if (this.config.device_id && this.mode === "view" && !this.drafts.size) {
      const active = this.zones[this.selected]?.entity;
      this.zones.splice(0, this.zones.length, ...this.entities.slots);
      this.selected = Math.max(
        0,
        this.zones.findIndex((zone) => zone.entity === active),
      );
      return;
    }
    // Keep each selected zone and its draft tied to the same entity as slots appear.
    for (const slot of this.entities.slots) {
      const existing = this.zones.find((zone) => zone.entity === slot.entity);
      if (existing) existing.name = slot.name;
      else this.zones.push(slot);
    }
  }

  private selectZone(index: number) {
    if (this.current?.draft && this.mode !== "view") this.current.draft.mode = this.mode;
    this.selected = index;
    this.mode = "view";
    this.current = undefined;
    this.coordinatesOpen = false;
    this.applied = false;
    this.drag = undefined;
    this.selection = undefined;
    this.exported = "";
    this.error = "";
    this.render();
  }

  private edit(points: Point[], clear = false) {
    if (!this.current) return;
    this.selection = undefined;
    const { zone, draft, state, reported } = this.current;
    // Start from the value displayed when editing began, even if a device
    // update arrived while the input was focused or the pointer was captured.
    const source = draft ? draft.source : state?.state;
    const restored =
      !clear &&
      source === state?.state &&
      points.length === reported.length &&
      points.every(([x, y], i) => reported[i]?.[0] === x && reported[i]?.[1] === y);
    if (restored) this.drafts.delete(zone);
    else this.drafts.set(zone, clear ? { source, points: [], clear: true } : { source, points });
    this.exported = "";
    this.error = "";
  }

  // Keep focused controls in the DOM while the radar and validation update.
  private update(id: string, html: string) {
    const section = this.root.getElementById(id);
    if (!section || this.rendered.get(id) === html) return;
    section.innerHTML = html;
    this.rendered.set(id, html);
    return section;
  }

  private render() {
    const { states, entities, config, selected } = this;
    const zones = this.zones.map((zone) => syncZone(zone, states, this.drafts));
    this.map = radarMap(entities, states, zones);
    const current = zones[selected];
    if (current?.state?.state !== this.current?.state?.state) this.selection = undefined;
    if (
      current &&
      this.current?.zone === current.zone &&
      this.current.draft?.awaiting !== undefined &&
      !current.draft
    ) {
      this.mode = "view";
      this.coordinatesOpen = false;
      this.applied = true;
    } else if (this.current?.state?.state !== current?.state?.state) {
      this.applied = false;
    }
    if (!current) this.zonesOpen = false;
    if (this.zonesOpen && current?.draft && this.mode === "view")
      this.mode = current.draft.mode ?? "edit";
    this.current = current;
    const controls =
      this.zonesOpen && current && zoneControls(current, this.map.bounds, entities.mode, states);
    const readings = [...entities.signals, ...entities.zoneSignals].flatMap((s) =>
      s.sources ? [s, ...s.sources] : [s],
    );
    const showSignals = this.signalsOpen && !this.zonesOpen && readings.length > 0;
    const radar = radarPlot(this.map, entities, zones, this.trails, {
      mode: this.pending || current?.draft?.awaiting !== undefined ? "view" : this.mode,
      selected: this.zonesOpen ? selected : -1,
      invalid: !!controls && !!controls.shapeError,
      snap: this.snap,
      selection: this.selection,
    });
    const needsDevice = !config.device_id && !config.entity_prefix;
    let setup = "";
    if (needsDevice) setup = "Edit this card to choose a device.";
    else if (
      !readings.length &&
      !entities.targets.length &&
      !entities.slots.length &&
      !entities.ranges.length &&
      !entities.angle
    )
      setup = "No matching sensor found. Check the device and its enabled entities.";
    this.update(
      "header",
      `${needsDevice ? icon : ""}<h2>${esc(entities.title)}</h2>${this.signalSummary(readings, radar.count)}`,
    );
    this.update("plot", setup ? `<p class="setup">${esc(setup)}</p>` : radar.svg);
    this.root.getElementById("signals")!.hidden = !showSignals;
    if (showSignals) this.updateSignals(readings, radar.targets);
    const editing = this.mode !== "view" && !this.pending && current?.draft?.awaiting === undefined;
    const fields = editing && this.coordinatesOpen && !current?.draft?.clear && current;
    if (!fields || !this.root.activeElement?.matches("[data-coordinate]")) {
      this.update("fields", fields ? this.zoneFields(fields.points) : "");
    }
    const incomplete =
      !!fields &&
      [...this.root.querySelectorAll("[data-coordinate]")].some(
        (input) => !Number.isFinite(coordinateValue(input)),
      );
    this.update("tools", editing && current && controls ? this.editTools(current, controls) : "");
    this.update(
      "exports",
      fields && controls ? this.exportFields(fields, controls, incomplete) : "",
    );
    const actions = this.update(
      "actions",
      current && controls
        ? this.zoneBar(
            zones,
            current,
            !!controls.write && !incomplete && this.selection?.kind !== "edge",
          )
        : this.overviewActions(readings.length > 0, !!current),
    );
    const select = actions?.querySelector("select");
    if (select && customElements.get("ha-select")) this.useHomeAssistantPicker(select);
    this.update(
      "message",
      this.error ? `<p role="alert" class="error message">${esc(this.error)}</p>` : "",
    );
  }

  private get signalsOpen() {
    return this.expanded.has("signals");
  }

  private get panelKey() {
    const { device_id, entity_prefix } = this.config;
    if (device_id) return `everything-presence-card.device.${device_id}`;
    if (entity_prefix) return `everything-presence-card.prefix.${entity_prefix}`;
    return undefined;
  }

  private async restorePanels() {
    const revision = ++this.panelRevision;
    this.expanded.clear();
    this.rendered.delete("signals");
    const key = this.panelKey;
    if (!key || !this.ha?.callWS) return;
    let data: unknown;
    try {
      data = await this.ha.callWS({ type: "frontend/get_user_data", key });
    } catch {
      return;
    }
    // A user interaction or device change takes precedence over a late response.
    if (
      revision !== this.panelRevision ||
      !data ||
      typeof data !== "object" ||
      !("value" in data) ||
      !Array.isArray(data.value)
    )
      return;
    for (const panel of ["signals", "occupancy", "target-1", "target-2", "target-3"]) {
      if (data.value.includes(panel)) this.expanded.add(panel);
    }
    if (this.signalsOpen && !this.zonesOpen) this.render();
  }

  private togglePanel(id: string) {
    if (this.expanded.has(id)) this.expanded.delete(id);
    else this.expanded.add(id);
    void this.savePanels();
  }

  private async savePanels() {
    this.panelRevision++;
    const key = this.panelKey;
    if (!key || !this.ha?.callWS) return;
    try {
      await this.ha.callWS({ type: "frontend/set_user_data", key, value: [...this.expanded] });
    } catch {
      // The panels still work in memory when the server is unavailable.
    }
  }

  private signalSummary(readings: Signal[], count: number) {
    const values = readings.map(({ state }) => state);
    if (!values.length && !count) return "";
    const on = count > 0 || values.includes("on");
    let label = values.includes("off") ? "Clear" : "Unavailable";
    const occupied = this.entities.occupancy?.state === "on";
    if (on) label = occupied ? "Occupied" : "Detected";
    if (count)
      label = `${occupied ? "Occupied · " : ""}${count} ${count === 1 ? "target" : "targets"}`;
    const summary = `class="summary ${on ? "active" : ""}" aria-live="polite"`;
    return this.zonesOpen
      ? `<span ${summary}>${label}</span>`
      : `<button ${summary} data-action="signals" aria-controls="signals" aria-expanded="${this.signalsOpen}">${label}</button>`;
  }

  private overviewActions(hasSignals: boolean, hasZones: boolean) {
    if (!hasSignals && !hasZones) return "";
    const signals = `<button data-action="signals" aria-expanded="${this.signalsOpen}" aria-controls="signals">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20v-4m5 4v-9m5 9V7m5 13V3"/></svg>
      Signals
    </button>`;
    const zones = `<button data-action="zones">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5h8m3 3v8m-3 3H8m-3-3V8 M3 3h4v4H3z M17 3h4v4h-4z M3 17h4v4H3z M17 17h4v4h-4z"/></svg>
      Edit zones
    </button>`;
    return `<footer class="overview">${hasSignals ? signals : ""}${hasZones ? zones : ""}</footer>`;
  }

  private showSources(button: Element, toggle = false) {
    const id = button.getAttribute("aria-controls");
    const panel = id && this.root.getElementById(id);
    if (!panel) return;
    if (toggle) this.togglePanel(id);
    panel.hidden = !this.expanded.has(id);
    button.setAttribute("aria-expanded", String(!panel.hidden));
  }

  private updateSignals(readings: Signal[], targets: ReturnType<typeof radarPlot>["targets"]) {
    // Keep the buttons in place while the sensor streams new coordinates.
    const rows = [this.entities.signals, this.entities.zoneSignals]
      .filter((group) => group.length)
      .map((group) => `<div>${group.map(signalRow).join("")}</div>`)
      .join("");
    const panel = this.update("signals", rows);
    panel?.querySelectorAll("[aria-controls]").forEach((button) => this.showSources(button));
    const buttons = this.root.querySelectorAll<HTMLButtonElement>("#signals [data-more]");
    buttons.forEach((button, index) => {
      const signal = readings[index];
      if (!signal) return;
      const { entity, name, state } = signal;
      const target = targets.find((t) => t.entity === entity);
      const status = signal.measurement ?? presenceLabels[state] ?? "Unknown";
      const detail = state === "on" ? (target?.detail ?? signal.detail ?? "") : "";
      const row = button.closest(".signal-group") ?? button;
      row.toggleAttribute("data-target", !!target);
      if (button.dataset.presence !== state || signal.measurement !== undefined) {
        button.dataset.presence = state;
        button.title = `${name} · ${status}`;
        const label = button.querySelector(".state");
        if (label) label.textContent = status;
      }
      const coordinates = row.querySelector("small");
      if (coordinates && coordinates.textContent !== detail) coordinates.textContent = detail;
      button.setAttribute("aria-description", detail ? `${status} · ${detail}` : status);
    });
  }

  private useHomeAssistantPicker(select: HTMLSelectElement) {
    const picker = document.createElement("ha-select");
    // Earlier HA versions use a different ha-select API.
    if (!("options" in picker)) return;
    Object.assign(picker, {
      ariaLabel: select.ariaLabel,
      title: select.title,
      disabled: select.disabled,
      value: select.value,
      options: Array.from(select.options, ({ value, label }) => ({ value, label })),
    });
    picker.addEventListener("selected", (event) => {
      const index = Number(eventValue(event));
      if (!this.pending && this.zones[index] && index !== this.selected) this.selectZone(index);
    });
    select.replaceWith(picker);
  }

  private zoneBar(zones: ZoneView[], current: ZoneView, canApply: boolean) {
    const { zone, points, draft, state } = current;
    const editing = this.mode !== "view";
    const waiting = draft?.awaiting !== undefined;
    const conflict = draft && draft.source !== state?.state;
    const options = zones.map(
      ({ zone, draft }, i) =>
        `<option value="${i}" ${i === this.selected ? "selected" : ""}>${esc(zone.name)}${draft ? " •" : ""}</option>`,
    );
    const picker = `<select aria-label="Zone" title="${esc(zone.entity)}" ${this.pending ? "disabled" : ""}>${options.join("")}</select>`;
    if (!editing)
      return `<footer>${picker}
      ${action("done", "Done")}
      ${action("edit", points.length ? "Edit zone" : "Draw zone", { primary: true })}
    </footer>${this.applied ? `<span role="status" class="applied">Applied</span>` : ""}`;

    const busy = waiting || this.pending;
    const applyLabel = draft?.clear ? "Apply deletion" : "Apply";
    return `<footer>
        ${picker}
        ${action("reset", waiting || conflict ? "Reload" : "Cancel", { disabled: this.pending })}
        ${action("save", busy ? "Applying…" : applyLabel, { primary: true, disabled: !canApply || busy })}
      </footer>
      <button class="destination" data-more="${esc(zone.entity)}">${esc(zone.entity)}</button>`;
  }

  private pointTools(selection: PointSelection, count: number) {
    const placing = selection.kind === "edge";
    const content = placing
      ? `<span role="status">Tap the map to place the new point</span>`
      : `<span>Point ${selection.index + 1}</span>
         ${action("add-point", "Add point", { disabled: count >= NATIVE_LIMIT })}
         ${action("remove-point", "Remove point", { disabled: count <= 3 })}`;
    return `<div class="tools point-tools">${content}
      ${iconButton("close", placing ? "Cancel point placement" : "Deselect point", 'data-action="deselect"')}
    </div>`;
  }

  private editTools(
    { points, reported, draft, zone }: ZoneView,
    controls: ReturnType<typeof zoneControls>,
  ) {
    const rectangle = this.mode === "rectangle";
    const drawing = this.mode === "draw" || rectangle;
    const { enable, error } = controls;
    const needPoints = drawing && points.length < 3;
    const guidance = rectangle
      ? points.length
        ? "Tap the opposite corner"
        : "Drag or tap two opposite corners"
      : ["Tap the map to add points", "Add 2 more points", "Add 1 more point"][points.length];
    const tools = draft?.clear
      ? `<p role="status">Delete ${esc(zone.name)} from the device?</p>`
      : `<div class="tools">
      ${
        rectangle || (drawing && !points.length)
          ? action("rectangle", rectangle ? "Polygon" : "Rectangle")
          : action("draw", drawing ? "Finish drawing" : "Redraw", { disabled: needPoints })
      }
      ${drawing && points.length ? iconButton("undo", "Undo point", 'data-action="undo"') : ""}
      ${action("snap", "Snap ¼ m", { pressed: this.snap, primary: this.snap })}
      ${action("coordinates", "Coordinates", { expanded: this.coordinatesOpen })}
      ${!drawing && reported.length ? action("clear", "Delete zone") : ""}
    </div>`;
    const selection = this.selection;
    return `${selection ? this.pointTools(selection, points.length) : tools}
    ${needPoints ? `<p class="guidance" role="status">${guidance}</p>` : ""}
    ${
      enable
        ? `<div class="mode-note">
      <span>This switches the device from rectangular to polygon zones.</span>
      ${action("enable-polygons", "Enable polygon mode", { disabled: !available(this.states[enable]) })}
    </div>`
        : ""
    }
    ${error && (!needPoints || error !== controls.shapeError) ? `<p class="error" role="alert">${esc(error)}</p>` : ""}`;
  }

  private zoneFields(points: Point[]) {
    const input = customElements.get("ha-input") ? "ha-input" : "input";
    const rows = points.map(
      ([x, y], i) => `<div class="vertex-row">
      <span>${i + 1}</span>
      <${input} type="number" step="0.01" aria-label="Vertex ${i + 1} X" accessible-label="Vertex ${i + 1} X" data-coordinate="${i},0" value="${x}"></${input}>
      <${input} type="number" step="0.01" aria-label="Vertex ${i + 1} Y" accessible-label="Vertex ${i + 1} Y" data-coordinate="${i},1" value="${y}"></${input}>
      ${iconButton("plus", `Insert after vertex ${i + 1}`, `data-after="${i}" ${points.length >= NATIVE_LIMIT || this.mode !== "edit" ? "disabled" : ""}`)}
      ${iconButton("close", `Remove vertex ${i + 1}`, `data-remove="${i}" ${points.length <= 3 && this.mode === "edit" ? "disabled" : ""}`)}
    </div>`,
    );
    return `<div class="vertex-row"><span>#</span><span>X (m)</span><span>Y (m)</span></div>
      <div class="vertices">${rows.join("")}</div>`;
  }

  private exportFields(
    { points }: ZoneView,
    controls: ReturnType<typeof zoneControls>,
    incomplete: boolean,
  ) {
    return `<div class="export">
        <span>${points.length}/${NATIVE_LIMIT} vertices</span>
        ${action("export", "Export points", { disabled: !!controls.shapeError || incomplete })}
      </div>
      ${
        this.exported
          ? `<label>Points (metres)<textarea readonly rows="4">${esc(this.exported)}</textarea></label>`
          : ""
      }`;
  }

  private async submit(action: "save" | "enable-polygons") {
    if (!this.ha || !this.current) return;
    // Check the latest reported state again before sending a service call.
    const view = syncZone(this.current.zone, this.states, this.drafts);
    const { enable, write } = zoneControls(view, this.map.bounds, this.entities.mode, this.states);
    try {
      let call: ServiceCall;
      if (action === "save") {
        if (!write || !view.draft) return;
        view.draft.awaiting = write.value;
        call = write.call;
      } else {
        if (!enable) return;
        call = settingService(enable, undefined, this.states[enable]);
      }
      if (
        this.config.device_id &&
        this.ha.entities?.[call[2].entity_id]?.device_id !== this.config.device_id
      )
        throw new Error("This entity no longer belongs to the selected device.");
      this.pending = true;
      this.selection = undefined;
      this.error = "";
      this.render();
      await this.ha.callService(...call);
    } catch (error) {
      if (action === "save" && view.draft) delete view.draft.awaiting;
      this.error = errorMessage(error);
    } finally {
      this.pending = false;
      this.render();
    }
  }

  private handleClick({ target }: Event) {
    if (!(target instanceof Element) || this.pending) return;
    if (
      target instanceof SVGElement &&
      target.closest("svg[data-map]") &&
      (this.mode === "view" || this.mode === "edit")
    ) {
      const marker = target.closest<SVGGElement>("[data-xy-target]");
      const reading = marker && this.entities.targets[Number(marker.dataset.xyTarget)];
      if (!this.zonesOpen && reading) {
        const before = this.expanded.size;
        this.expanded.add("signals");
        if (reading.sources?.length) {
          this.expanded.add(detailId(reading));
          this.rendered.delete("signals");
        }
        if (this.expanded.size !== before) void this.savePanels();
        this.render();
        return;
      }
      const index = target.closest("[data-zone-index]")?.getAttribute("data-zone-index");
      if (index != null && (!this.zonesOpen || Number(index) !== this.selected)) {
        this.zonesOpen = true;
        this.selectZone(Number(index));
      }
      return;
    }
    const button = target.closest<HTMLElement>("button, ha-button, ha-icon-button");
    if (!button || button.hasAttribute("disabled")) return;
    const { more, remove, after, action } = button.dataset;
    if (action === "signals") {
      const section = button.closest("header") ? "header" : "footer";
      this.togglePanel("signals");
      this.render();
      this.root
        .querySelector<HTMLElement>(`${section} [data-action="signals"]`)
        ?.focus({ preventScroll: true });
      return;
    }
    if (action === "sources") {
      this.showSources(button, true);
      return;
    }
    if (more) {
      this.dispatchEvent(
        new CustomEvent("hass-more-info", {
          bubbles: true,
          composed: true,
          detail: { entityId: more },
        }),
      );
      return;
    }
    if (!this.current) return;
    const { zone, points, draft } = this.current;
    if (draft?.awaiting !== undefined && action !== "reset") return;
    switch (action) {
      case "deselect":
        this.selection = undefined;
        break;
      case "add-point":
        if (this.selection?.kind === "vertex" && points.length < NATIVE_LIMIT)
          this.selection = { kind: "edge", index: this.selection.index };
        break;
      case "remove-point":
        if (this.selection?.kind === "vertex" && points.length > 3)
          this.edit(points.toSpliced(this.selection.index, 1));
        break;
      case "zones":
      case "done":
        this.zonesOpen = action === "zones";
        this.applied = false;
        break;
      case "save":
      case "enable-polygons":
        void this.submit(action);
        return;
      case "edit":
        this.mode = points.length ? "edit" : "draw";
        this.applied = false;
        break;
      case "coordinates":
        this.coordinatesOpen = !this.coordinatesOpen;
        break;
      case "snap":
        this.snap = !this.snap;
        break;
      case "rectangle":
        this.mode = this.mode === "rectangle" ? "draw" : "rectangle";
        break;
      case "draw":
        if (this.mode === "draw") {
          this.mode = "edit";
        } else {
          if (points.length && !window.confirm("Replace the current polygon draft?")) return;
          this.edit([]);
          this.mode = "draw";
        }
        break;
      case "undo":
        this.edit(points.slice(0, -1));
        break;
      case "clear":
        if (!this.current.reported.length || this.current.loadError) return;
        if (draft && !window.confirm("Discard your edits and mark this zone for deletion?")) return;
        this.coordinatesOpen = false;
        this.edit([], true);
        break;
      case "reset":
        if (
          draft &&
          !draft.clear &&
          !window.confirm("Discard this draft and reload the reported polygon?")
        )
          return;
        this.drafts.delete(zone);
        this.selectZone(this.selected);
        return;
      case "export":
        this.exported = JSON.stringify(points, null, 2);
        break;
      default:
        if (after !== undefined && points.length < NATIVE_LIMIT) {
          const mid = midpoint(points, Number(after));
          if (mid) this.edit(points.toSpliced(Number(after) + 1, 0, mid));
        } else if (remove !== undefined && (points.length > 3 || this.mode !== "edit")) {
          this.edit(points.toSpliced(Number(remove), 1));
        }
    }
    this.render();
  }

  private handleInput({ target }: Event) {
    if (this.pending) return;
    if (!(target instanceof HTMLElement) || !target.dataset.coordinate || !this.current) return;
    const [index, axis] = target.dataset.coordinate.split(",").map(Number);
    const points = structuredClone(this.current.points);
    const vertex = index === undefined ? undefined : points[index];
    const value = coordinateValue(target);
    if (vertex && (axis === 0 || axis === 1) && Number.isFinite(value)) {
      vertex[axis] = value;
      this.edit(points);
    }
    this.render();
  }

  private endGesture(event: PointerEvent) {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointer) return;
    this.drag = undefined;
    // A cancelled gesture must restore the original SVG, including the handles.
    this.rendered.delete("plot");
    if (event.type === "pointerup") drag.move(event);
    if (event.type === "pointerup" && drag.points) {
      this.edit(drag.points);
      if (this.mode === "rectangle" && drag.points.length === 4) this.mode = "edit";
    } else if (event.type === "pointerup") {
      this.selection = drag.selection;
    }
    this.render();
  }
}

if (!customElements.get("everything-presence-card"))
  customElements.define("everything-presence-card", EverythingPresenceCard);
if (!customElements.get("everything-presence-card-editor"))
  customElements.define("everything-presence-card-editor", EverythingPresenceCardEditor);
window.customCards ??= [];
if (!window.customCards.some((c) => c.type === "everything-presence-card"))
  window.customCards.push({
    type: "everything-presence-card",
    name: "Everything Presence",
    description: "Presence radar and polygon zone editor",
    preview: true,
  });

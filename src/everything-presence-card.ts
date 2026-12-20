import { normalizeConfig } from "./config.ts";
import { discover, type Signal } from "./discovery.ts";
import { action, coordinateValue, errorMessage, esc, eventValue, iconButton } from "./dom.ts";
import { EverythingPresenceCardEditor } from "./editor.ts";
import { MAP_PADDING, mapProjection, NATIVE_LIMIT } from "./geometry.ts";
import { available, settingService } from "./home-assistant.ts";
import icon from "./icon.svg" with { type: "text" };
import { radarMap, radarPlot, vertices, type MapMode } from "./radar.ts";
import { styles } from "./styles.ts";
import { TargetTrails } from "./trails.ts";
import type { CardConfig, HomeAssistant, Point, ServiceCall, Zone } from "./types.ts";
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

function signalRow({ entity, name, shortName, sources }: Signal): string {
  const label = esc(shortName ?? name);
  const group = !!sources?.length;
  const reading = `<button data-more="${esc(entity)}" aria-label="${esc(name)}">
    ${group ? "" : `<span>${label}</span>`}<span class="state"></span>${group ? "" : "<small></small>"}
  </button>`;
  if (!group) return reading;
  const id = `sources-${esc(entity)}`;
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
  private coordinatesOpen = false;
  private readonly expanded = new Set<string>();
  private applied = false;
  private drag: { pointer: number; vertex: number } | undefined;
  private exported = "";
  private pending = false;
  private error = "";

  constructor() {
    super();
    this.root.innerHTML = `<style>${styles}</style><ha-card>
      <header id="header" class="card-header"></header>
      <div class="card-content">
        <div id="overview">
          <div id="plot"></div>
          <aside id="signals" aria-label="Presence detection signals"></aside>
        </div>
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
    this.root.addEventListener("pointerdown", (event) => {
      if (event instanceof PointerEvent) this.pointerDown(event);
    });
    this.root.addEventListener("pointermove", (event) => {
      if (event instanceof PointerEvent) this.pointerMove(event);
    });
    for (const type of ["pointerup", "pointercancel"]) {
      this.root.addEventListener(type, () => {
        if (!this.drag) return;
        this.drag = undefined;
        this.render();
      });
    }
  }

  static getConfigElement() {
    return document.createElement("everything-presence-card-editor");
  }

  static getStubConfig(): CardConfig {
    return {};
  }

  disconnectedCallback() {
    this.trails.clear();
    this.root.querySelectorAll("[data-trail]").forEach((trail) => trail.remove());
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
    this.drafts.clear();
    this.trails.clear();
    this.expanded.clear();
    this.rendered.delete("signals");
    this.refreshEntities();
    this.selectZone(0);
  }

  private get states() {
    return this.entities.states;
  }

  set hass(hass: HomeAssistant) {
    const previous = this.entities;
    const sameRegistry =
      this.config.device_id &&
      this.ha &&
      this.ha.entities === hass.entities &&
      this.ha.devices === hass.devices;
    this.ha = hass;
    // Unrelated state updates are common. Only re-scan the full entity registry
    // when its membership changes.
    if (sameRegistry && previous.ids.every((id) => previous.states[id] === hass.states[id])) return;
    this.refreshEntities(sameRegistry ? previous.ids : undefined);
    if (this.drag || this.pending || this.root.activeElement?.matches("textarea")) return;
    // Preserve the displayed source until a focused field has a draft.
    if (this.root.activeElement?.matches("[data-coordinate]") && !this.current?.draft) return;

    const { ids } = this.entities;
    if (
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
    this.selected = index;
    this.mode = "view";
    this.current = undefined;
    this.coordinatesOpen = false;
    this.applied = false;
    this.drag = undefined;
    this.exported = "";
    this.error = "";
    this.render();
  }

  private edit(points: Point[], clear = false) {
    if (!this.current) return;
    const { zone, draft, state } = this.current;
    // Start from the value displayed when editing began, even if a device
    // update arrived while the input was focused or the pointer was captured.
    const source = draft ? draft.source : state?.state;
    this.drafts.set(zone, clear ? { source, points: [], clear: true } : { source, points });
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
    if (current?.draft && this.mode === "view") this.mode = "edit";
    this.current = current;
    const controls = current && zoneControls(current, this.map.bounds, entities.mode, states);
    const radar = radarPlot(
      this.map,
      entities,
      zones,
      selected,
      this.pending || current?.draft?.awaiting !== undefined ? "view" : this.mode,
      !!controls?.shapeError,
      this.trails,
    );
    const needsDevice = !config.device_id && !config.entity_prefix;
    let setup = "";
    if (needsDevice) setup = "Edit this card to choose a device.";
    else if (
      !entities.signals.length &&
      !entities.targets.length &&
      !entities.slots.length &&
      !entities.ranges.length &&
      !entities.angle
    )
      setup = "No matching sensor found. Check the device and its enabled entities.";
    const readings = entities.signals.flatMap((s) => (s.sources ? [s, ...s.sources] : s));
    this.update(
      "header",
      `${needsDevice ? icon : ""}<h2>${esc(entities.title)}</h2>${this.signalSummary(readings, radar.count)}`,
    );
    this.update("plot", setup ? `<p class="setup">${esc(setup)}</p>` : radar.svg);
    this.updateSignals(readings, radar.targets);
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
      current && controls ? this.zoneBar(zones, current, !!controls.write && !incomplete) : "",
    );
    const select = actions?.querySelector("select");
    if (select && customElements.get("ha-select")) this.useHomeAssistantPicker(select);
    this.update(
      "message",
      this.error ? `<p role="alert" class="error message">${esc(this.error)}</p>` : "",
    );
  }

  private signalSummary(readings: Signal[], count: number) {
    const values = readings.map(({ state }) => state);
    if (!values.length && !count) return "";
    const on = count > 0 || values.includes("on");
    let label = values.includes("off") ? "Clear" : "Unavailable";
    if (on) label = "Detected";
    if (count) label = `${count} ${count === 1 ? "target" : "targets"}`;
    return `<span class="summary ${on ? "active" : ""}" aria-live="polite">${label}</span>`;
  }

  private showSources(button: Element, toggle = false) {
    const id = button.getAttribute("aria-controls");
    const panel = id && this.root.getElementById(id);
    if (!panel) return;
    if (toggle) {
      if (this.expanded.has(id)) this.expanded.delete(id);
      else this.expanded.add(id);
    }
    panel.hidden = !this.expanded.has(id);
    button.setAttribute("aria-expanded", String(!panel.hidden));
  }

  private updateSignals(readings: Signal[], targets: ReturnType<typeof radarPlot>["targets"]) {
    // Keep the buttons in place while the sensor streams new coordinates.
    const rows = this.entities.signals.map(signalRow).join("");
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
      ${this.applied ? `<span role="status" class="applied">Applied</span>` : ""}
      ${action("edit", points.length ? "Edit zone" : "Draw zone", { primary: true })}
    </footer>`;

    const busy = waiting || this.pending;
    const applyLabel = draft?.clear ? "Apply deletion" : "Apply";
    return `<footer>
        ${picker}
        ${action("reset", waiting || conflict ? "Reload" : "Cancel", { disabled: this.pending })}
        ${action("save", busy ? "Applying…" : applyLabel, { primary: true, disabled: !canApply || busy })}
      </footer>
      <button class="destination" data-more="${esc(zone.entity)}">${esc(zone.entity)}</button>`;
  }

  private editTools(
    { points, reported, draft, zone }: ZoneView,
    controls: ReturnType<typeof zoneControls>,
  ) {
    const drawing = this.mode === "draw";
    const { enable, error } = controls;
    const needPoints = drawing && points.length < 3;
    const guidance = ["Tap the map to add points", "Add 2 more points", "Add 1 more point"][
      points.length
    ];
    const tools = draft?.clear
      ? `<p role="status">Delete ${esc(zone.name)} from the device?</p>`
      : `<div class="tools">
      ${action("draw", drawing ? "Finish drawing" : "Redraw", { disabled: needPoints })}
      ${drawing ? iconButton("undo", "Undo point", `data-action="undo" ${points.length ? "" : "disabled"}`) : ""}
      ${action("coordinates", "Coordinates", { expanded: this.coordinatesOpen })}
      ${!drawing && reported.length ? action("clear", "Delete zone") : ""}
    </div>`;
    return `${tools}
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
      ${iconButton("close", `Remove vertex ${i + 1}`, `data-remove="${i}"`)}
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
    if (target instanceof SVGElement && target.closest("svg[data-map]") && this.mode !== "draw") {
      const index = target.closest("[data-zone-index]")?.getAttribute("data-zone-index");
      if (index != null && Number(index) !== this.selected) this.selectZone(Number(index));
      return;
    }
    const button = target.closest<HTMLElement>("button, ha-button, ha-icon-button");
    if (!button || button.hasAttribute("disabled")) return;
    const { more, remove, action } = button.dataset;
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
        if (remove === undefined) return;
        this.edit(points.filter((_, i) => i !== Number(remove)));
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

  private mapPoint(event: PointerEvent): Point | undefined {
    const matrix = this.root.querySelector<SVGSVGElement>("svg[data-map]")?.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const b = this.map.bounds;
    const { scale } = mapProjection(b);
    const clamp = (n: number, min: number, max: number) =>
      Number(Math.max(min, Math.min(max, n)).toFixed(2));
    return [
      clamp(b.x_min + (point.x - MAP_PADDING) / scale, b.x_min, b.x_max),
      clamp(b.y_max - (point.y - MAP_PADDING) / scale, b.y_min, b.y_max),
    ];
  }

  private pointerDown(event: PointerEvent) {
    if (
      this.pending ||
      !this.current ||
      this.mode === "view" ||
      this.current.draft?.awaiting !== undefined ||
      event.button !== 0 ||
      !(event.target instanceof SVGElement)
    )
      return;
    const svg = event.target.closest<SVGSVGElement>("svg[data-map]");
    if (!svg) return;
    const vertex = event.target.closest("[data-vertex]")?.getAttribute("data-vertex");
    if (vertex != null) {
      this.drag = { vertex: Number(vertex), pointer: event.pointerId };
      svg.setPointerCapture(event.pointerId);
      event.preventDefault();
    } else if (this.mode === "draw") {
      const { points } = this.current;
      const point = this.mapPoint(event);
      if (point && points.length < NATIVE_LIMIT) this.edit([...points, point]);
      this.render();
    }
  }

  private pointerMove(event: PointerEvent) {
    if (!this.current || this.drag?.pointer !== event.pointerId) return;
    const point = this.mapPoint(event);
    if (!point) return;
    const { vertex } = this.drag;
    const points = this.current.points.slice();
    points[vertex] = point;
    this.edit(points);

    // Keep the captured SVG in the DOM until pointerup.
    const projection = mapProjection(this.map.bounds);
    this.root
      .querySelector(`[data-vertex="${vertex}"]`)
      ?.setAttribute(
        "transform",
        `translate(${projection.sx(point[0])} ${projection.sy(point[1])})`,
      );
    this.root
      .querySelector("[data-selected-zone]")
      ?.setAttribute("points", vertices(points, projection));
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

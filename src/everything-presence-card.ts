import { normalizeConfig } from "./config.ts";
import { discover } from "./discovery.ts";
import { errorMessage, esc } from "./dom.ts";
import { EverythingPresenceCardEditor } from "./editor.ts";
import { MAP_PADDING, mapProjection, polygonLimit } from "./geometry.ts";
import { available, settingService } from "./home-assistant.ts";
import { radarPlot, vertices } from "./radar.ts";
import { styles } from "./styles.ts";
import type { CardConfig, HomeAssistant, Point, ServiceCall, Zone } from "./types.ts";
import { assignSlots, syncZone, zoneControls, type Draft, type ZoneView } from "./zones.ts";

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
};

export class EverythingPresenceCard extends HTMLElement {
  private readonly root = this.attachShadow({ mode: "open" });
  private readonly drafts = new Map<Zone, Draft>();
  private config = normalizeConfig({});
  private entities = discover(this.config, {});
  private ha?: HomeAssistant;
  private signature = "";

  private selected = 0;
  private current: ZoneView | undefined;
  private drawing = false;
  private drag: { pointer: number; vertex: number } | undefined;
  private exported = "";
  private pending = false;
  private error = "";

  constructor() {
    super();
    this.root.addEventListener("click", (event) => this.handleClick(event));
    this.root.addEventListener("change", (event) => this.handleChange(event));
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
    return {
      title: "Everything Presence",
      entity_prefix: "everything_presence_one",
      zones: [{ name: "Zone 1", points: [] }],
    };
  }

  getCardSize() {
    return 10;
  }

  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  setConfig(config: CardConfig) {
    this.config = normalizeConfig(config);
    this.drafts.clear();
    this.refreshEntities();
    this.selectZone(0);
  }

  private get states() {
    return this.ha?.states ?? {};
  }

  set hass(hass: HomeAssistant) {
    const previous = this.ha;
    this.ha = hass;
    this.refreshEntities();
    if (this.drag || this.pending || this.root.activeElement?.matches("input,select,textarea"))
      return;

    // Explicit target IDs can be outside the device prefix.
    const { ids, targets } = this.entities;
    const signature = JSON.stringify([
      ids,
      targets.map(({ x, y, distance, active }) =>
        [x, y, distance, active].map((id) => id && hass.states[id]),
      ),
    ]);
    if (signature === this.signature && ids.every((id) => previous?.states[id] === hass.states[id]))
      return;
    this.signature = signature;
    this.render();
  }

  private refreshEntities() {
    this.entities = discover(this.config, this.states);
    if (this.ha) assignSlots(this.config.zones, this.entities.slots, this.states, this.drafts);
  }

  private selectZone(index: number) {
    this.selected = index;
    this.drawing = false;
    this.drag = undefined;
    this.exported = "";
    this.error = "";
    this.render();
  }

  private edit(points: Point[]) {
    if (!this.current) return;
    const { zone, draft, state } = this.current;
    // Start from the value displayed when editing began, even if a device
    // update arrived while the input was focused or the pointer was captured.
    this.drafts.set(zone, { ...(draft ?? { source: state?.state }), points });
    this.exported = "";
    this.error = "";
  }

  private render() {
    const { states, entities, config, selected } = this;
    const zones = config.zones.map((zone) => syncZone(zone, states, this.drafts));
    const current = zones[selected];
    this.current = current;
    const controls = current && zoneControls(current, config.bounds, entities.mode, states);
    this.root.innerHTML = `<style>${styles}</style>
      <ha-card>
        <header>
          <div><h2>${esc(config.title)}</h2><small>Polygon zones · Live presence</small></div>
          <span class="badge">${entities.ids.length} entities</span>
        </header>
        <div class="body">
          ${current ? this.toolbar(zones, current, controls?.enable) : ""}
          <div class="radar-layout">
            ${radarPlot(config, entities, states, zones, selected, controls?.invalid ?? true)}
            ${this.presencePanel()}
          </div>
          ${
            current && controls
              ? this.zoneFields(current, controls)
              : '<p class="muted">No polygon slots found. Check the device prefix and enable its polygon entities.</p>'
          }
        </div>
        ${this.error ? `<div role="alert" class="message error">${esc(this.error)}</div>` : ""}
      </ha-card>`;
  }

  private presencePanel() {
    const signals = this.entities.signals.map(({ entity, name }) => {
      const state = this.states[entity];
      const status = state ? (presenceLabels[state.state] ?? "Unknown") : "Not found";
      const color =
        state?.state === "on" ? "detected" : state?.state === "off" ? "clear" : "unknown";
      return `<div class="signal" data-presence="${esc(entity)}">
        <button class="link" data-more="${esc(entity)}">${esc(name ?? state?.attributes.friendly_name ?? entity)}</button>
        <span class="signal-state ${color}">${status}</span>
      </div>`;
    });
    return `<aside class="presence-panel" aria-label="Presence detection signals">
      <h3>Presence signals</h3>
      <div class="signal-list" aria-live="polite">${
        signals.join("") ||
        '<p class="muted">No presence signals found. Set an entity prefix or presence_entities.</p>'
      }</div>
    </aside>`;
  }

  private toolbar(zones: ZoneView[], current: ZoneView, enable?: string) {
    const mode = enable
      ? `<div class="note">Polygon mode is off.
      <button data-action="enable-polygons" ${available(this.states[enable]) ? "" : "disabled"}>Enable polygon mode</button>
    </div>`
      : "";
    const options = zones.map(
      ({ zone, draft }, i) =>
        `<option value="${i}" ${i === this.selected ? "selected" : ""}>${esc(zone.name)} · ${zone.type}${draft ? " •" : ""}</option>`,
    );
    return `${mode}
      <div class="toolbar">
        <select aria-label="Zone" data-zone ${this.pending ? "disabled" : ""}>${options.join("")}</select>
        <button data-action="draw" aria-pressed="${this.drawing}">${this.drawing ? "Finish drawing" : "Draw polygon"}</button>
        <button data-action="undo" ${current.points.length ? "" : "disabled"}>Undo point</button>
        <button data-action="reset">Reload</button>
      </div>
      <p class="muted" data-edit-hint>${this.drawing ? "Click the map to add vertices, then finish drawing." : "Drag vertices or edit coordinates below."}</p>`;
  }

  private zoneFields({ zone, points }: ZoneView, controls: ReturnType<typeof zoneControls>) {
    const bounds = this.config.bounds;
    const entity = esc(zone.entity ?? "Not mapped");
    const rows = points.map(
      ([x, y], i) => `<div class="vertex-row">
      <span>${i + 1}</span>
      <label><small>X (m)</small><input type="number" step="0.01" aria-label="Vertex ${i + 1} X" data-coordinate="${i},0" value="${x}"></label>
      <label><small>Y (m)</small><input type="number" step="0.01" aria-label="Vertex ${i + 1} Y" data-coordinate="${i},1" value="${y}"></label>
      <button data-remove="${i}" aria-label="Remove vertex ${i + 1}">×</button>
    </div>`,
    );
    return `<div class="write-target" data-write-target>
        <span class="muted">Device polygon entity</span>
        <code title="${entity}">${entity}</code>
        ${zone.entity ? `<button data-more="${entity}">Entity details</button>` : ""}
      </div>
      <div class="legend">
        <span>X ${bounds.x_min} to ${bounds.x_max} m · Y ${bounds.y_min} to ${bounds.y_max} m</span>
        <span>${points.length}/${controls.limit} vertices</span>
      </div>
      <div class="vertices">${rows.join("")}</div>
      <div class="toolbar">
        <button data-action="export" ${controls.invalid ? "disabled" : ""}>Export points & zone</button>
        <button class="primary" data-action="save" ${controls.write && !this.pending ? "" : "disabled"}>${this.pending ? "Writing…" : "Write polygon"}</button>
      </div>
      ${controls.error ? `<p class="error" role="alert" data-write-reason>${esc(controls.error)}</p>` : ""}
      ${
        this.exported
          ? `<label><small>Points (metres)</small><textarea readonly rows="4">${esc(this.exported)}</textarea></label>
        <label><small>Zone configuration (copy into the editor's zones array; includes its type)</small><textarea readonly rows="5">${esc(JSON.stringify({ ...zone, points }, null, 2))}</textarea></label>`
          : ""
      }`;
  }

  private async submit(action: "save" | "enable-polygons") {
    if (!this.ha || !this.current) return;
    // Check the latest reported state again before sending a service call.
    const view = syncZone(this.current.zone, this.states, this.drafts);
    const { enable, write } = zoneControls(
      view,
      this.config.bounds,
      this.entities.mode,
      this.states,
    );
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
    const button = target.closest("button");
    if (!button || button.disabled) return;
    const { more, remove, action } = button.dataset;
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
    switch (action) {
      case "save":
      case "enable-polygons":
        void this.submit(action);
        return;
      case "draw":
        if (!this.drawing) {
          if (points.length && !window.confirm("Replace the current polygon draft?")) return;
          this.edit([]);
        }
        this.drawing = !this.drawing;
        break;
      case "undo":
        this.edit(points.slice(0, -1));
        break;
      case "reset":
        if (draft && !window.confirm("Discard this draft and reload the reported polygon?")) return;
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

  private handleChange({ target }: Event) {
    if (this.pending) return;
    if (target instanceof HTMLSelectElement && target.hasAttribute("data-zone")) {
      this.selectZone(Number(target.value));
      return;
    }
    if (!(target instanceof HTMLInputElement) || !target.dataset.coordinate || !this.current)
      return;
    const [index, axis] = target.dataset.coordinate.split(",").map(Number);
    const points = structuredClone(this.current.points);
    const vertex = index === undefined ? undefined : points[index];
    if (vertex && (axis === 0 || axis === 1) && Number.isFinite(target.valueAsNumber)) {
      vertex[axis] = target.valueAsNumber;
      this.edit(points);
    }
    this.render();
  }

  private mapPoint(event: PointerEvent): Point | undefined {
    const matrix = this.root.querySelector("svg")?.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const b = this.config.bounds;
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
      event.button !== 0 ||
      !(event.target instanceof SVGElement)
    )
      return;
    const svg = event.target.closest("svg");
    if (!svg) return;
    if (this.drawing) {
      const { zone, points } = this.current;
      const point = this.mapPoint(event);
      if (point && points.length < polygonLimit(zone)) this.edit([...points, point]);
      this.render();
    } else if (event.target.dataset.vertex !== undefined) {
      this.drag = { vertex: Number(event.target.dataset.vertex), pointer: event.pointerId };
      svg.setPointerCapture(event.pointerId);
      event.preventDefault();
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
    const projection = mapProjection(this.config.bounds);
    const circle = this.root.querySelector(`[data-vertex="${vertex}"]`);
    circle?.setAttribute("cx", String(projection.sx(point[0])));
    circle?.setAttribute("cy", String(projection.sy(point[1])));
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

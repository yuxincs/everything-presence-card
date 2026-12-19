import { normalizeConfig } from "./config.ts";
import { discover } from "./discovery.ts";
import { errorMessage, esc } from "./dom.ts";
import { EverythingPresenceCardEditor } from "./editor.ts";
import {
  encodePolygon,
  mapProjection,
  polygonAvailable,
  polygonFormat,
  polygonLimit,
  radarArc,
  reportedPolygon,
  targetCoverage,
  validatePolygon,
} from "./geometry.ts";
import { available, settingService, unitScale } from "./home-assistant.ts";
import { styles } from "./styles.ts";
import type { CardConfig, EntityState, HomeAssistant, Point, ZoneConfig } from "./types.ts";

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
  private readonly _drafts = new Map<number, Point[]>();
  private readonly _dirty = new Set<number>();
  private readonly _sources = new Map<number, string | undefined>();
  private readonly _writes = new Map<number, string>();

  private _config = normalizeConfig({});
  private _entities = discover(this._config, {});
  private _hass?: HomeAssistant;
  private _signature = "";
  private _zone = 0;
  private _pending = false;
  private _draw = false;
  private _drag: number | undefined;
  private _pointer: number | undefined;
  private _export = "";
  private _message = "";
  private _error = false;
  private _loadError = "";

  constructor() {
    super();
    this.root.addEventListener("click", (e) => this._click(e));
    this.root.addEventListener("change", (e) => this._change(e));
    this.root.addEventListener("pointerdown", (e) => {
      if (e instanceof window.PointerEvent) this._pointerDown(e);
    });
    this.root.addEventListener("pointermove", (e) => {
      if (e instanceof window.PointerEvent) this._pointerMove(e);
    });
    this.root.addEventListener("pointerup", () => this._pointerEnd());
    this.root.addEventListener("pointercancel", () => this._pointerEnd());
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
  setConfig(config: CardConfig) {
    this._config = normalizeConfig(config);
    this._drafts.clear();
    this._sources.clear();
    this._dirty.clear();
    this._writes.clear();
    this._zone = 0;
    this._draw = false;
    this._export = "";
    this._message = "";
    this._refreshEntities();
    this._render();
  }

  set hass(hass: HomeAssistant) {
    const previous = this._hass;
    this._hass = hass;
    this._refreshEntities();
    if (
      this._drag !== undefined ||
      this.root.activeElement?.matches("input,select,textarea") ||
      this._pending
    )
      return;

    const { ids, targets } = this._entities;
    const signature =
      ids.join("|") +
      JSON.stringify(
        targets.map((t) => [t.x, t.y, t.distance, t.active].map((id) => this._state(id))),
      );
    if (
      signature !== this._signature ||
      ids.some((id) => previous?.states[id] !== hass.states[id])
    ) {
      this._signature = signature;
      this._render();
    }
  }

  getCardSize() {
    return 10;
  }
  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }

  private _state(id: string | undefined): EntityState | undefined {
    return id ? this._hass?.states[id] : undefined;
  }

  private _refreshEntities() {
    this._entities = discover(this._config, this._hass?.states ?? {});
    if (!this._hass) return;
    const { slots } = this._entities;
    const claimed = new Set(this._config.zones.map((z) => z.entity));
    for (const [i, z] of this._config.zones.entries()) {
      if (z.entity || z.format === "json") continue;
      const slot = slots.find((s) => {
        const state = this._state(s.entity);
        return (
          s.type === z.type &&
          !claimed.has(s.entity) &&
          state &&
          polygonAvailable(s, state) &&
          ["", "unknown"].includes(state.state.trim())
        );
      });
      if (!slot) continue;
      const points = this._drafts.get(i) ?? z.points ?? [];
      z.entity = slot.entity;
      z.format = "native";
      claimed.add(slot.entity);
      this._sources.set(i, this._state(slot.entity)?.state);
      if (points.length) {
        this._drafts.set(i, structuredClone(points));
        this._dirty.add(i);
      }
    }
    for (const slot of slots) {
      if (!claimed.has(slot.entity)) {
        this._config.zones.push({ ...slot, max_vertices: 20 });
        claimed.add(slot.entity);
      }
    }
  }

  private _polygonIndicator(zone: ZoneConfig) {
    return `<div class="write-target" data-write-target><span class="muted">Device polygon entity</span><code title="${esc(zone.entity ?? "Not mapped")}">${esc(zone.entity ?? "Not mapped")}</code>${zone.entity ? `<button data-more="${esc(zone.entity)}">Entity details</button>` : ""}</div>`;
  }
  private _writeProblem(zone: ZoneConfig, points: Point[]) {
    if (!zone?.entity)
      return "No device polygon slot mapped. Enable the device's Polygon Zone/Exclusion text entities and check the entity prefix, or set this zone's entity and format in the card editor.";
    const state = this._state(zone.entity);
    if (!state)
      return `Polygon entity ${zone.entity} is not in Home Assistant's loaded states. Check the zone's entity mapping in the card editor; disabled entities are not loaded.`;
    if (state.state === "unavailable")
      return `Polygon entity ${zone.entity} exists, but Home Assistant reports unavailable. Open its entity details to check its connection.`;
    if (!polygonAvailable(zone, state))
      return `Polygon entity ${zone.entity} exists, but its state is ${state.state}.`;
    if (state.state !== this._sources.get(this._zone))
      return "The device polygon changed while you were editing. Export your draft or reload before writing.";
    try {
      reportedPolygon(zone, state);
      const error = validatePolygon(points, this._config.bounds, polygonLimit(zone));
      if (error) return error;
      settingService(zone.entity, encodePolygon(points, polygonFormat(zone)), state, {
        initializeText: polygonFormat(zone) === "native",
      });
    } catch (e) {
      return errorMessage(e);
    }
    const mode = polygonFormat(zone) === "native" ? this._entities.mode : undefined;
    if (mode && this._state(mode)?.state !== "on")
      return "Enable polygon mode before writing. This switches the device from rectangular to polygon zones.";
    if (this._writes.has(this._zone))
      return "Waiting for Home Assistant to report the written polygon. Reload to read the current state.";
    if (!this._dirty.has(this._zone)) return "Draw or edit the polygon to enable writing.";
    return this._pending ? "A request is in progress." : "";
  }

  private _presencePanel() {
    const signals = this._entities.signals;
    return `<aside class="presence-panel" aria-label="Presence detection signals"><h3>Presence signals</h3><div class="signal-list" aria-live="polite">${
      signals.length
        ? signals
            .map((signal) => {
              const state = this._state(signal.entity);
              const status = !state ? "Not found" : (presenceLabels[state.state] ?? "Unknown");
              return `<div class="signal" data-presence="${esc(signal.entity)}"><button class="link" data-more="${esc(signal.entity)}">${esc(signal.name ?? state?.attributes.friendly_name ?? signal.entity)}</button><span class="signal-state ${state?.state === "on" ? "detected" : state?.state === "off" ? "clear" : "unknown"}">${status}</span></div>`;
            })
            .join("")
        : '<p class="muted">No presence signals found. Set an entity prefix or presence_entities.</p>'
    }</div></aside>`;
  }

  private _coverageRadar() {
    const configured = this._config.radar,
      id = this._entities.range,
      state = this._state(id);
    const tracking =
      this._entities.targets.some((t) => t.x && t.y) || this._entities.slots.length > 0;
    const angleId = this._entities.angle,
      angleState = this._state(angleId);
    const validAngle =
      angleState &&
      available(angleState) &&
      angleState.state.trim() !== "" &&
      Number.isFinite(Number(angleState.state)) &&
      ["°", "º", "deg", "degrees"].includes(angleState.attributes.unit_of_measurement ?? "");
    const radar = {
      ...configured,
      fov: configured.fov === "auto" ? (tracking ? 120 : 90) : configured.fov,
      heading: configured.heading + (validAngle ? Number(angleState.state) : 0),
      angleNote:
        configured.fov === "auto"
          ? tracking
            ? "Nominal LD2450 horizontal field of view: 120°."
            : "Sensor type unknown; using schematic 90° field of view."
          : `Manual field of view: ${configured.fov}°.`,
      headingNote: validAngle
        ? `Cone follows ${angleId} (${angleState.state}°); reported coordinates are already rotated by the firmware.`
        : angleId
          ? `Installation angle unavailable or has unsupported units; using manual heading ${configured.heading}°.`
          : "",
    };
    const scale = unitScale(state);
    const range = scale ? Number(state?.state) * scale : NaN;
    if (
      state &&
      available(state) &&
      state.state.trim() !== "" &&
      Number.isFinite(range) &&
      range >= 0
    ) {
      return {
        ...radar,
        range,
        rangeNote: `Range follows ${id} (${state.state} ${state.attributes.unit_of_measurement}).`,
      };
    }
    return {
      ...radar,
      rangeNote: id
        ? `Cannot read a valid Max Distance in m, cm or mm from ${id}; showing manual fallback ${radar.range} m.`
        : `No Max Distance entity found; showing manual range ${radar.range} m.`,
    };
  }

  private _points(): Point[] {
    const draft = this._drafts.get(this._zone);
    if (draft) return draft;
    const zone = this._config.zones[this._zone];
    if (!zone) return [];
    const state = this._state(zone.entity);
    let points = zone.points ?? [];
    if (state && polygonAvailable(zone, state)) {
      try {
        points = reportedPolygon(zone, state);
      } catch {
        this._loadError =
          polygonFormat(zone) === "json"
            ? "The polygon entity is not a JSON array of [x, y] vertices. Check its firmware format before writing."
            : "The polygon entity is not a native x:y;x:y string in millimetres.";
      }
    }
    this._sources.set(this._zone, state?.state);
    const copy = structuredClone(points);
    this._drafts.set(this._zone, copy);
    return copy;
  }
  private _edit(points: Point[]) {
    this._drafts.set(this._zone, points);
    this._dirty.add(this._zone);
    this._message = "";
  }

  private _render() {
    const { ids } = this._entities;
    // Refresh clean zones from the device while preserving unsaved edits.
    for (const [i, zone] of this._config.zones.entries()) {
      const reported = this._state(zone.entity)?.state;
      const pending = this._writes.get(i);
      if (pending !== undefined && reported === pending) {
        this._sources.set(i, pending);
        this._writes.delete(i);
        this._dirty.delete(i);
        this._drafts.delete(i);
        this._message = "Polygon saved: Home Assistant reports the written coordinates.";
        this._error = false;
      }
      if (!this._dirty.has(i) && reported !== this._sources.get(i)) this._drafts.delete(i);
    }
    const content = this._zones();
    this.root.innerHTML = `<style>${styles}</style><ha-card><header><div><h2>${esc(this._config.title)}</h2><small>Polygon zones · Live presence</small></div><span class="badge">${ids.length} entities</span></header><div class="body">${content}</div>${this._message && this._error ? `<div role="alert" class="message ${this._error ? "error" : ""}">${esc(this._message)}</div>` : ""}</ha-card>`;
  }

  private _zones() {
    this._loadError = "";
    const zone = this._config.zones[this._zone],
      p = this._points(),
      b = this._config.bounds,
      radar = this._coverageRadar();
    const projection = mapProjection(b),
      { sx, sy, height, viewHeight } = projection;
    const error = validatePolygon(p, b, polygonLimit(zone)),
      state = this._state(zone?.entity);
    if (state && polygonAvailable(zone, state)) {
      try {
        reportedPolygon(zone, state);
      } catch {
        this._loadError =
          polygonFormat(zone) === "json"
            ? "The polygon entity is not a JSON array of [x, y] vertices. Check its firmware format before writing."
            : "The polygon entity is not a native x:y;x:y string in millimetres.";
      }
    }
    const conflict = this._dirty.has(this._zone) && state?.state !== this._sources.get(this._zone);
    const writeProblem = zone ? this._writeProblem(zone, p) : "",
      writable = zone && !writeProblem;
    const quietProblem =
      writeProblem.startsWith("Draw or edit") ||
      writeProblem.startsWith("Waiting for") ||
      writeProblem === "A request is in progress." ||
      (writeProblem === error && !this._dirty.has(this._zone) && p.length === 0);
    const visibleError =
      this._loadError || (conflict ? writeProblem : "") || (!quietProblem ? writeProblem : "");
    const vertices = p.map(([x, y]) => `${sx(x)},${sy(y)}`).join(" ");
    const otherZones = this._config.zones
      .map((z, i) => {
        if (i === this._zone) return "";
        let points = this._drafts.get(i) ?? z.points ?? [];
        const overlayState = this._state(z.entity);
        if (!this._drafts.has(i) && overlayState && polygonAvailable(z, overlayState)) {
          try {
            points = reportedPolygon(z, overlayState);
          } catch {
            return "";
          }
        }
        const color = z.type === "exclusion" ? "#fa8e94" : "#63d8ba";
        return `<polygon data-zone-overlay="${i}" points="${points.map(([x, y]) => `${sx(x)},${sy(y)}`).join(" ")}" fill="${color}15" stroke="${color}" stroke-width="1.5" ${z.type === "exclusion" ? 'stroke-dasharray="6 4"' : ""}><title>${esc(z.name)} · ${z.type}${z.entity ? "" : " · draft"}</title></polygon>`;
      })
      .join("");
    const labels: string[] = [];
    const targets = this._entities.targets
      .map((t, i) => {
        const name = t.name ?? `Target ${i + 1}`,
          active = !t.active || this._state(t.active)?.state === "on";
        if (!active) {
          const signal = this._state(t.active)?.state;
          labels.push(
            `${name}: ${signal === "off" ? "clear" : signal ? `active signal ${signal}` : "active entity missing; enable target-active reporting or configure its entity"}`,
          );
          return "";
        }
        if (t.coordinateError) {
          labels.push(`${name}: ${t.coordinateError}`);
          return "";
        }
        const numeric = (id: string, scale = t.scale ?? 1) => {
          const s = this._state(id);
          return s && available(s) && s.state.trim() !== "" && Number.isFinite(Number(s.state))
            ? Number(s.state) * scale
            : null;
        };
        if (t.distance !== undefined) {
          const distance = numeric(t.distance);
          if (distance === null || distance < 0) {
            labels.push(`${name}: distance unavailable`);
            return "";
          }
          labels.push(`${name}: ${Number(distance.toFixed(3))} m · bearing unknown`);
          return distance > 0
            ? `<path data-range-target="${i}" d="${radarArc(radar, distance, projection)}" fill="none" stroke="#f6bb63" stroke-width="4" stroke-dasharray="8 4"><title>${esc(labels.at(-1))}</title></path>`
            : "";
        }
        const x = numeric(t.x, t.xScale ?? t.scale ?? 1),
          y = numeric(t.y, t.yScale ?? t.scale ?? 1);
        if (x === null || y === null) {
          labels.push(`${name}: coordinates unavailable`);
          return "";
        }
        const outside = x < b.x_min || x > b.x_max || y < b.y_min || y > b.y_max;
        const coverage = targetCoverage(x, y, radar);
        labels.push(
          `${name}: X ${Number(x.toFixed(3))}, Y ${Number(y.toFixed(3))} m${outside ? " · outside map" : ""}${coverage.outsideAngle ? " · outside nominal cone angle" : ""}${coverage.outsideRange ? " · beyond drawn range" : ""}`,
        );
        if (outside) return "";
        const targetColor = ["#f6bb63", "#79bcff", "#d4a0ff"][((t.slot ?? i + 1) - 1) % 3];
        return `<g data-xy-target="${i}" data-target-name="${esc(name)}"><circle cx="${sx(x)}" cy="${sy(y)}" r="7" fill="${targetColor}" stroke="#fff" stroke-width="1"><title>${esc(labels.at(-1))}</title></circle><text x="${sx(x) + 11}" y="${sy(y) - 8}" fill="${targetColor}" font-size="11">${esc(name)}</text></g>`;
      })
      .join("");
    const cone = radarArc(radar, radar.range, projection);
    const rings =
      radar.range > 0
        ? [0.25, 0.5, 0.75]
            .map(
              (fraction) =>
                `<path d="${radarArc(radar, radar.range * fraction, projection)}" fill="none" stroke="#63d8ba" stroke-opacity=".18"/>`,
            )
            .join("")
        : "";
    const color = zone?.type === "exclusion" ? "#fa8e94" : error ? "#e7a85a" : "#63d8ba";
    const mode = polygonFormat(zone) === "native" ? this._entities.mode : undefined;
    return `      ${mode && this._state(mode)?.state !== "on" ? `<div class="note">Polygon mode is off. <button data-action="enable-polygons" ${!available(this._state(mode)) ? "disabled" : ""}>Enable polygon mode</button></div>` : ""}
      ${zone ? `<div class="toolbar"><select aria-label="Zone" data-zone ${this._pending ? "disabled" : ""}>${this._config.zones.map((z, i) => `<option value="${i}" ${i === this._zone ? "selected" : ""}>${esc(z.name)} · ${z.type}${this._dirty.has(i) ? " •" : ""}</option>`).join("")}</select><button data-action="draw" aria-pressed="${!!this._draw}">${this._draw ? "Finish drawing" : "Draw polygon"}</button><button data-action="undo" ${!p.length ? "disabled" : ""}>Undo point</button><button data-action="reset">Reload</button></div>` : ""}
      ${zone ? `<p class="muted" data-edit-hint>${this._draw ? "Click the map to add vertices, then finish drawing." : "Drag vertices or edit coordinates below."}</p>` : ""}
      <div class="radar-layout"><div class="radar-plot"><svg aria-describedby="target-diagnostics" viewBox="0 0 400 ${viewHeight}" style="aspect-ratio:400/${viewHeight}" role="img" aria-label="Radar coverage, targets and polygon map. Use coordinate inputs below for keyboard editing.">
        <desc id="target-diagnostics">${esc(labels.join("; "))}</desc>
        <defs><pattern id="grid" width="${projection.scale}" height="${projection.scale}" x="24" y="24" patternUnits="userSpaceOnUse"><path d="M ${projection.scale} 0 L 0 0 0 ${projection.scale}" fill="none" stroke="currentColor" opacity=".10"/></pattern><clipPath id="map-clip"><rect x="24" y="24" width="352" height="${height}"/></clipPath></defs>
        <rect x="24" y="24" width="352" height="${height}" fill="url(#grid)" stroke="currentColor" stroke-opacity=".15"/>
        <g clip-path="url(#map-clip)">${radar.range > 0 ? `<path data-coverage d="${cone} L ${sx(radar.x)} ${sy(radar.y)} Z" fill="#63d8ba12" stroke="#63d8ba" stroke-opacity=".45"><title>${esc([radar.angleNote, radar.headingNote, radar.rangeNote].filter(Boolean).join(" "))}</title></path>` : ""}${rings}${otherZones}
        <polygon data-selected-zone points="${vertices}" fill="${color}25" stroke="${color}" stroke-width="2" ${zone?.type === "exclusion" ? 'stroke-dasharray="6 4"' : ""}/>
        ${p.map(([x, y], i) => `<circle class="vertex" data-vertex="${i}" cx="${sx(x)}" cy="${sy(y)}" r="5"><title>Vertex ${i + 1}: ${x}, ${y} m</title></circle>`).join("")}
        ${targets}<circle data-radar cx="${sx(radar.x)}" cy="${sy(radar.y)}" r="5" fill="#63d8ba"><title>Sensor position · configured</title></circle></g>
        <text x="24" y="16" fill="currentColor" font-size="11" opacity=".6">Y ↑ · 1 m grid · ${radar.fov}° / ${radar.range} m configured</text><text x="345" y="${viewHeight - 5}" fill="currentColor" font-size="11" opacity=".6">X →</text>
      </svg>
      <div class="legend"><span>Green: detection · Red dashed: exclusion · Coloured dots: targets · Gold arcs: distance</span></div></div>${this._presencePanel()}</div>
      ${
        zone
          ? `${this._polygonIndicator(zone)}<div class="legend"><span>X ${b.x_min} to ${b.x_max} m · Y ${b.y_min} to ${b.y_max} m</span><span>${p.length}/${polygonLimit(zone)} vertices</span></div>
      <div class="vertices">${p.map(([x, y], i) => `<div class="vertex-row"><span>${i + 1}</span><label><small>X (m)</small><input type="number" step="0.01" aria-label="Vertex ${i + 1} X" data-coordinate="${i},0" value="${x}"></label><label><small>Y (m)</small><input type="number" step="0.01" aria-label="Vertex ${i + 1} Y" data-coordinate="${i},1" value="${y}"></label><button data-remove="${i}" aria-label="Remove vertex ${i + 1}">×</button></div>`).join("")}</div>
      <div class="toolbar"><button data-action="export" ${error ? "disabled" : ""}>Export points & zone</button><button class="primary" data-action="save" ${!writable ? "disabled" : ""}>${this._pending ? "Writing…" : "Write polygon"}</button></div>
      ${visibleError ? `<p class="error" role="alert" data-write-reason>${esc(visibleError)}</p>` : ""}
      ${this._export ? `<label><small>Points (metres)</small><textarea readonly rows="4">${esc(this._export)}</textarea></label><label><small>Zone configuration (copy into the editor's zones array; includes its type)</small><textarea readonly rows="5">${esc(JSON.stringify({ ...zone, points: p }, null, 2))}</textarea></label>` : ""}`
          : '<p class="muted">No polygon slots found. Check the device prefix and enable its polygon entities.</p>'
      }`;
  }

  private _more(id: string) {
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId: id },
      }),
    );
  }
  private async _call(id: string) {
    if (!this._hass) return;
    try {
      const args = settingService(id, undefined, this._state(id));
      this._pending = true;
      this._message = "Sending…";
      this._error = false;
      this._render();
      await this._hass.callService(...args);
      this._message =
        "Request accepted by Home Assistant. Check the reported state for confirmation.";
    } catch (e) {
      this._message = errorMessage(e);
      this._error = true;
    } finally {
      this._pending = false;
      this._render();
    }
  }
  private async _save() {
    if (!this._hass) return;
    const zone = this._config.zones[this._zone],
      points = this._points(),
      index = this._zone;
    try {
      const error = validatePolygon(points, this._config.bounds, polygonLimit(zone));
      if (error) throw new Error(error);
      if (!zone?.entity)
        throw new Error("No polygon entity configured. Export this draft instead.");
      if (this._writes.has(index))
        throw new Error(
          "Waiting for the previous polygon write to be reported. Reload before retrying.",
        );
      if (this._state(zone.entity)?.state !== this._sources.get(index))
        throw new Error("Device polygon changed. Export or reload before writing.");
      const state = this._state(zone.entity);
      if (!state || !polygonAvailable(zone, state))
        throw new Error(this._writeProblem(zone, points));
      reportedPolygon(zone, state);
      const mode = polygonFormat(zone) === "native" ? this._entities.mode : undefined;
      if (mode && this._state(mode)?.state !== "on")
        throw new Error("Enable polygon mode before writing.");
      const value = encodePolygon(points, polygonFormat(zone));
      const args = settingService(zone.entity, value, state, {
        initializeText: polygonFormat(zone) === "native",
      });
      this._writes.set(index, value);
      this._pending = true;
      this._error = false;
      this._message = "Writing polygon…";
      this._render();
      await this._hass.callService(...args);
      // Keep the draft until a reported state confirms it, or the user explicitly reloads.
      this._message =
        "Write accepted by Home Assistant. Reload to read the reported polygon and verify the device applied it.";
    } catch (e) {
      this._writes.delete(index);
      this._message = errorMessage(e);
      this._error = true;
    } finally {
      this._pending = false;
      this._render();
    }
  }
  private _click(e: Event) {
    if (!(e.target instanceof Element)) return;
    const el = e.target.closest("button");
    if (!el || el.disabled || this._pending) return;
    const d = el.dataset;
    if (d.more) {
      this._more(d.more);
      return;
    }
    if (d.remove !== undefined) {
      this._edit(this._points().filter((_, i) => i !== Number(d.remove)));
      this._render();
      return;
    }
    if (d.action === "enable-polygons") {
      const id = this._entities.mode;
      if (id) void this._call(id);
      return;
    }
    const p = this._points();
    if (d.action === "draw") {
      if (!this._draw && p.length && !window.confirm("Replace the current polygon draft?")) return;
      if (!this._draw) this._edit([]);
      this._draw = !this._draw;
    }
    if (d.action === "undo") this._edit(p.slice(0, -1));
    if (d.action === "reset") {
      if (
        this._dirty.has(this._zone) &&
        !window.confirm("Discard this draft and reload the reported polygon?")
      )
        return;
      this._drafts.delete(this._zone);
      this._dirty.delete(this._zone);
      this._draw = false;
      this._export = "";
      this._message = "";
      this._writes.delete(this._zone);
    }
    if (d.action === "export") this._export = JSON.stringify(p, null, 2);
    if (d.action === "save") {
      void this._save();
      return;
    }
    this._render();
  }
  private _change({ target }: Event) {
    if (this._pending) return;
    if (target instanceof HTMLSelectElement && target.dataset.zone !== undefined) {
      this._zone = Number(target.value);
      this._draw = false;
      this._export = "";
      this._message = "";
      this._render();
    }
    if (target instanceof HTMLInputElement && target.dataset.coordinate) {
      const [index, axis] = target.dataset.coordinate.split(",").map(Number);
      const value = Number(target.value);
      const points = structuredClone(this._points());
      const vertex = index === undefined ? undefined : points[index];
      if (vertex && (axis === 0 || axis === 1) && target.value.trim() && Number.isFinite(value)) {
        vertex[axis] = value;
        this._edit(points);
        this._export = "";
      }
      this._render();
    }
  }

  private _mapPoint(e: PointerEvent): Point | null {
    const svg = this.root.querySelector("svg"),
      matrix = svg?.getScreenCTM();
    if (!matrix) return null;
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()),
      b = this._config.bounds;
    const { scale } = mapProjection(b);
    return [
      Number(Math.max(b.x_min, Math.min(b.x_max, b.x_min + (point.x - 24) / scale)).toFixed(2)),
      Number(Math.max(b.y_min, Math.min(b.y_max, b.y_max - (point.y - 24) / scale)).toFixed(2)),
    ];
  }
  private _pointerDown(e: PointerEvent) {
    if (
      this._pending ||
      !this._config.zones[this._zone] ||
      e.button !== 0 ||
      !(e.target instanceof SVGElement)
    )
      return;
    const svg = e.target.closest("svg");
    if (!svg) return;
    const point = this._mapPoint(e);
    if (!point) return;
    if (this._draw) {
      const p = this._points();
      if (p.length < polygonLimit(this._config.zones[this._zone])) this._edit([...p, point]);
      this._export = "";
      this._render();
    } else if (e.target.dataset.vertex !== undefined) {
      this._drag = Number(e.target.dataset.vertex);
      this._pointer = e.pointerId;
      svg.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
  }
  private _pointerMove(e: PointerEvent) {
    if (this._drag === undefined || e.pointerId !== this._pointer) return;
    const point = this._mapPoint(e);
    if (!point) return;
    const p = structuredClone(this._points());
    p[this._drag] = point;
    this._edit(p);
    this._export = "";
    // Keep the captured SVG in the DOM until pointerup.
    const { sx, sy } = mapProjection(this._config.bounds);
    const circle = this.root.querySelector(`[data-vertex="${this._drag}"]`);
    circle?.setAttribute("cx", String(sx(point[0])));
    circle?.setAttribute("cy", String(sy(point[1])));
    this.root
      .querySelector("[data-selected-zone]")
      ?.setAttribute("points", p.map(([x, y]) => `${sx(x)},${sy(y)}`).join(" "));
  }
  private _pointerEnd() {
    if (this._drag !== undefined) {
      this._drag = undefined;
      this._pointer = undefined;
      this._render();
    }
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

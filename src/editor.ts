import { validateConfig } from "./config.ts";
import { errorMessage, esc } from "./dom.ts";
import { styles } from "./styles.ts";
import type { CardConfig, HomeAssistant } from "./types.ts";

const fields = [
  ["title", "Title"],
  ["entity_prefix", "Entity prefix (without the domain)"],
  ["entities", "Additional entity IDs (one per line)"],
] as const;

function readField(key: string, value: string): unknown {
  if (key === "entities") return value.split(/[\s,]+/).filter(Boolean);
  if (key === "title" || key === "entity_prefix") return value;
  return JSON.parse(value);
}

export class EverythingPresenceCardEditor extends HTMLElement {
  private readonly root = this.attachShadow({ mode: "open" });
  private config: CardConfig = {};
  hass?: HomeAssistant;

  constructor() {
    super();
    this.root.addEventListener("change", ({ target }) => {
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
      const key = target.dataset.key;
      const alert = this.root.querySelector('[role="alert"]');
      if (!key || !alert) return;
      try {
        const next: unknown = {
          ...structuredClone(this.config),
          [key]: readField(key, target.value),
        };
        validateConfig(next);
        this.config = next;
        alert.textContent = "";
        this.dispatchEvent(
          new CustomEvent("config-changed", {
            bubbles: true,
            composed: true,
            detail: { config: next },
          }),
        );
      } catch (error) {
        alert.textContent = errorMessage(error);
      }
    });
  }

  setConfig(config: CardConfig) {
    this.config = structuredClone(config);
    this.render();
  }

  private render() {
    const c = this.config;
    this.root.innerHTML = `<style>${styles}label{display:block;margin:16px 0}label input{display:block;width:100%;margin-top:6px}textarea{margin-top:6px}p{line-height:1.6}</style><p>Choose an entity prefix, or paste the entity IDs you want to expose. Enable disabled configuration entities on the Home Assistant device page first.</p>${fields
      .map(
        ([key, label]) =>
          `<label>${label}${key === "entities" ? `<textarea rows="3" data-key="entities">${esc((c.entities ?? []).join("\n"))}</textarea>` : `<input data-key="${key}" value="${esc(c[key] ?? "")}">`}</label>`,
      )
      .join(
        "",
      )}<label>Zones (JSON)<textarea aria-label="Zones JSON" rows="8" data-key="zones">${esc(JSON.stringify(c.zones ?? [{ name: "Zone 1", points: [] }], null, 2))}</textarea><small>Each zone: name, type (detection/exclusion), optional text/input_text entity, format (native/json), points: [[x,y],…], Map points use metres. Native Lite/Pro entities are discovered by prefix and use x:y;x:y in mm, up to 20 vertices. Set format:"native" for renamed native entities; custom JSON entities use format:"json". Empty device slots are assigned automatically. Exclusions map to firmware exclusion slots.</small></label>
      <label>Map bounds (metres, JSON)<textarea rows="5" data-key="bounds">${esc(JSON.stringify(c.bounds ?? { x_min: -8, x_max: 8, y_min: 0, y_max: 8 }, null, 2))}</textarea></label>
      <label>Radar coverage (schematic, JSON)<textarea rows="5" data-key="radar">${esc(JSON.stringify(c.radar ?? { x: 0, y: 0, heading: 0, fov: "auto", range: 8 }, null, 2))}</textarea><small>fov:"auto" uses nominal 120° for Lite/Pro tracking; a number sets a manual full angle. heading 0 points up (+Y), 90 right (+X). Cone range follows Max Distance automatically (m/cm/mm); range is the manual fallback. Set range_entity to override discovery, e.g. "number.living_room_max_distance". On Pro use its tracking range for the tracking cone. The cone follows the firmware installation-angle entity; set angle_entity for a renamed ID or follow_installation_angle:false to opt out. heading adds an offset. Reported dots are not rotated again.</small></label>
      <label>Live targets (JSON)<textarea rows="4" data-key="targets">${esc(JSON.stringify(c.targets ?? null, null, 2))}</textarea><small>X/Y dots: [{"x":"sensor.target_x","y":"sensor.target_y","active":"binary_sensor.target_present","scale":0.001}]. Distance arcs: [{"distance":"sensor.target_distance","active":"binary_sensor.mmwave","scale":1}]. Use null or omit targets for automatic Lite/Pro X/Y discovery (or EP1 distance arcs); [] disables it. Per-target active reporting is required for discovered dots. Scale 1 = metres, 0.001 = mm.</small></label>
      <label>Presence signals (JSON; omit for automatic discovery)<textarea rows="4" data-key="presence_entities">${esc(JSON.stringify(c.presence_entities ?? null, null, 2))}</textarea><small>Use null for automatic discovery, [] to hide signals, or [{"entity":"binary_sensor.room_occupancy","name":"Overall occupancy"}].</small></label><p class="error" role="alert"></p>`;
  }
}

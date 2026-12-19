import { defaultBounds, defaultCoverage, validateConfig } from "./config.ts";
import { errorMessage, esc } from "./dom.ts";
import { editorStyles } from "./styles.ts";
import type { CardConfig, HomeAssistant } from "./types.ts";

function json(value: unknown) {
  return esc(JSON.stringify(value, null, 2));
}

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

  setConfig(value: CardConfig) {
    const config = structuredClone(value);
    this.config = config;
    const zones = config.zones ?? [{ name: "Zone 1", points: [] }];

    this.root.innerHTML = `
      <style>${editorStyles}</style>
      <p>Choose an entity prefix, or paste the entity IDs you want to expose. Enable disabled
        configuration entities on the Home Assistant device page first.</p>
      <label>Title<input data-key="title" value="${esc(config.title)}"></label>
      <label>Entity prefix (without the domain)
        <input data-key="entity_prefix" value="${esc(config.entity_prefix)}">
      </label>
      <label>Additional entity IDs (one per line)
        <textarea rows="3" data-key="entities">${esc((config.entities ?? []).join("\n"))}</textarea>
      </label>
      <label>Zones (JSON)
        <textarea aria-label="Zones JSON" rows="8" data-key="zones">${json(zones)}</textarea>
        <small>Each zone: name, type (detection/exclusion), optional text/input_text entity, format
          (native/json), points: [[x,y],…], Map points use metres. Native Lite/Pro entities
          are discovered by prefix and use x:y;x:y in mm, up to 20 vertices. Set
          format:"native" for renamed native entities; custom JSON entities use format:"json".
          Empty device slots are assigned automatically. Exclusions map to firmware exclusion
          slots.</small>
      </label>
      <label>Map bounds (metres, JSON)
        <textarea rows="5" data-key="bounds">${json(config.bounds ?? defaultBounds)}</textarea>
      </label>
      <label>Radar coverage (schematic, JSON)
        <textarea rows="5" data-key="radar">${json(config.radar ?? defaultCoverage)}</textarea>
        <small>fov:"auto" uses nominal 120° for Lite/Pro tracking; a number sets a manual full
          angle. heading 0 points up (+Y), 90 right (+X). Cone range follows Max Distance
          automatically (m/cm/mm); range is the manual fallback. Set range_entity to override
          discovery, e.g. "number.living_room_max_distance". On Pro use its tracking range for
          the tracking cone. The cone follows the firmware installation-angle entity; set
          angle_entity for a renamed ID or follow_installation_angle:false to opt out. heading
          adds an offset. Reported dots are not rotated again.</small>
      </label>
      <label>Live targets (JSON)
        <textarea rows="4" data-key="targets">${json(config.targets ?? null)}</textarea>
        <small>X/Y dots:
          [{"x":"sensor.target_x","y":"sensor.target_y","active":"binary_sensor.target_present","scale":0.001}].
          Distance arcs:
          [{"distance":"sensor.target_distance","active":"binary_sensor.mmwave","scale":1}].
          Use null or omit targets for automatic Lite/Pro X/Y discovery (or EP1 distance
          arcs); [] disables it. Per-target active reporting is required for discovered dots.
          Scale 1 = metres, 0.001 = mm.</small>
      </label>
      <label>Presence signals (JSON; omit for automatic discovery)
        <textarea rows="4" data-key="presence_entities">${json(config.presence_entities ?? null)}</textarea>
        <small>Use null for automatic discovery, [] to hide signals, or
          [{"entity":"binary_sensor.room_occupancy","name":"Overall occupancy"}].</small>
      </label>
      <p class="error" role="alert"></p>
    `;
  }
}

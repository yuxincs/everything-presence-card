/*! Everything Presence Card v0.0.1 | Apache-2.0 | Generated from src/ */

// src/home-assistant.ts
function available(state) {
  return !!state && state.state !== "unknown" && state.state !== "unavailable";
}
function unitScale(state) {
  switch (state?.attributes.unit_of_measurement) {
    case "m":
      return 1;
    case "cm":
      return 0.01;
    case "mm":
      return 1e-3;
    default:
      return void 0;
  }
}
function settingService(id, value, state, options = {}) {
  const [d] = id.split(".");
  if (!state) throw new Error("Entity is unavailable.");
  const canInitialize = state.state === "unknown" && (d === "button" || d === "input_button" || options.initializeText && d === "text");
  if (!available(state) && !canInitialize) throw new Error("Entity is unavailable.");
  if (d === "number" || d === "input_number") {
    const n = Number(value), { min, max, step } = state.attributes;
    if (String(value).trim() === "" || !Number.isFinite(n) || min != null && n < min || max != null && n > max)
      throw new Error("Value is outside the allowed range.");
    if (step !== void 0 && step > 0 && Math.abs((n - (min ?? 0)) / step - Math.round((n - (min ?? 0)) / step)) > 1e-6)
      throw new Error(`Use increments of ${step}.`);
    return [d, "set_value", { entity_id: id, value: n }];
  }
  if (d === "select" || d === "input_select") {
    if (typeof value !== "string" || !state.attributes.options?.includes(value))
      throw new Error("Choose an available option.");
    return [d, "select_option", { entity_id: id, option: value }];
  }
  if (d === "switch" || d === "light")
    return [d, state.state === "on" ? "turn_off" : "turn_on", { entity_id: id }];
  if (d === "button" || d === "input_button") return [d, "press", { entity_id: id }];
  if (d === "text" || d === "input_text") {
    const text = String(value), { min = 0, max = 255, pattern } = state.attributes;
    if (text.length < min || text.length > max || pattern && !new RegExp(`^(?:${pattern})$`).test(text))
      throw new Error("Text does not meet this entity's length or pattern constraints.");
    return [d, "set_value", { entity_id: id, value: text }];
  }
  throw new Error("This entity is read-only. Use its more-info dialog for additional actions.");
}

// src/geometry.ts
var EPS = 1e-8;
var NATIVE_LIMIT = 20;
var JSON_LIMIT = 256;
function nativePolygonSlot(entity) {
  const match = /^text\..*_(?:polygon|poly)_(zone|exclusion)_([1-4])$/.exec(entity ?? "");
  if (!match) return null;
  const slot = Number(match[2]);
  const type = match[1] === "exclusion" ? "exclusion" : "detection";
  if (type === "exclusion" && slot > 2) return null;
  return { type, slot };
}
function polygonFormat(zone) {
  return zone?.format ?? (nativePolygonSlot(zone?.entity) ? "native" : "json");
}
function polygonLimit(zone) {
  return polygonFormat(zone) === "native" ? Math.min(zone?.max_vertices ?? NATIVE_LIMIT, NATIVE_LIMIT) : Math.min(zone?.max_vertices ?? 32, JSON_LIMIT);
}
function polygonAvailable(zone, state) {
  return available(state) || polygonFormat(zone) === "native" && state?.state === "unknown";
}
function reportedPolygon(zone, state) {
  const format = polygonFormat(zone);
  return format === "native" && state.state === "unknown" ? [] : decodePolygon(state.state, format);
}
function isArray(value) {
  return Array.isArray(value);
}
function isPoint(value) {
  return isArray(value) && value.length === 2 && Number.isFinite(value[0]) && Number.isFinite(value[1]);
}
function parsePolygon(value) {
  const points = JSON.parse(value);
  if (!isArray(points) || !points.every(isPoint))
    throw new Error("Expected a JSON array of [x, y] vertices.");
  return points;
}
function nativeCoordinate(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < -2147483648 || n > 2147483647)
    throw new Error("Native polygon coordinate exceeds the integer range.");
  return n / 1e3;
}
function decodePolygon(value, format = "json") {
  if (format === "json") return parsePolygon(value);
  if (format !== "native") throw new Error("Unsupported polygon format.");
  const text = String(value).trim();
  if (!text) return [];
  if (!/^[+-]?\d+:[+-]?\d+(?:;[+-]?\d+:[+-]?\d+)*;?$/.test(text))
    throw new Error("Expected native x:y;x:y polygon coordinates in millimetres.");
  return text.replace(/;$/, "").split(";").map((vertex) => {
    const separator = vertex.indexOf(":");
    return [
      nativeCoordinate(vertex.slice(0, separator)),
      nativeCoordinate(vertex.slice(separator + 1))
    ];
  });
}
function encodePolygon(points, format = "json") {
  const error = validatePolygon(points, void 0, format === "native" ? NATIVE_LIMIT : JSON_LIMIT);
  if (error) throw new Error(error);
  if (format === "json") return JSON.stringify(points);
  if (format !== "native") throw new Error("Unsupported polygon format.");
  const value = points.map((p) => p.map((v) => Math.round(v * 1e3)).join(":")).join(";");
  const quantized = decodePolygon(value, "native");
  const roundedError = validatePolygon(quantized, void 0, NATIVE_LIMIT);
  if (roundedError)
    throw new Error(`Polygon is invalid after rounding to millimetres: ${roundedError}`);
  return value;
}
function cross(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}
function onSegment(a, b, p) {
  return Math.abs(cross(a, b, p)) < EPS && p[0] >= Math.min(a[0], b[0]) - EPS && p[0] <= Math.max(a[0], b[0]) + EPS && p[1] >= Math.min(a[1], b[1]) - EPS && p[1] <= Math.max(a[1], b[1]) + EPS;
}
function intersects(a, b, c, d) {
  return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0 || onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b);
}
function validatePolygon(points, bounds, maxVertices = 32) {
  if (!Array.isArray(points) || points.length < 3) return "Add at least three vertices.";
  if (points.length > maxVertices) return `Maximum ${maxVertices} vertices allowed.`;
  for (const p of points) {
    if (!isPoint(p)) return "Each vertex must contain two finite numbers.";
    if (bounds && (p[0] < bounds.x_min || p[0] > bounds.x_max || p[1] < bounds.y_min || p[1] > bounds.y_max))
      return "A vertex is outside the map bounds.";
  }
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return "Add at least three vertices.";
  let area = 0;
  for (const [i, a] of points.entries()) {
    const previous = points[i - 1] ?? last;
    const b = points[i + 1] ?? first;
    if (points.some((p, j) => j !== i && Math.hypot(p[0] - a[0], p[1] - a[1]) < EPS))
      return "Vertices must be distinct.";
    if (Math.abs(cross(previous, a, b)) < EPS) return "Remove collinear vertices.";
    area += a[0] * b[1] - b[0] * a[1];
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      const c = points[j];
      const d = points[j + 1] ?? first;
      if (c && intersects(a, b, c, d)) return "Polygon edges must not cross or touch.";
    }
  }
  return Math.abs(area) < EPS ? "Polygon must have a nonzero area." : null;
}
var MAP_WIDTH = 400;
var MAP_PADDING = 24;
var PLOT_WIDTH = MAP_WIDTH - 2 * MAP_PADDING;
function mapProjection(b) {
  const scale = PLOT_WIDTH / (b.x_max - b.x_min);
  const height = (b.y_max - b.y_min) * scale;
  return {
    scale,
    height,
    viewHeight: height + 2 * MAP_PADDING,
    sx: (x) => MAP_PADDING + (x - b.x_min) * scale,
    sy: (y) => MAP_PADDING + (b.y_max - y) * scale
  };
}
function radarArc(radar, distance, projection) {
  const { sx, sy } = projection;
  const point = (angle) => [
    sx(radar.x + distance * Math.sin(angle * Math.PI / 180)),
    sy(radar.y + distance * Math.cos(angle * Math.PI / 180))
  ];
  const a = point(radar.heading - radar.fov / 2);
  const b = point(radar.heading + radar.fov / 2);
  return `M ${a.join(" ")} A ${distance * projection.scale} ${distance * projection.scale} 0 ${radar.fov > 180 ? 1 : 0} 1 ${b.join(" ")}`;
}
function targetCoverage(x, y, radar) {
  const distance = Math.hypot(x - radar.x, y - radar.y);
  const bearing = Math.atan2(x - radar.x, y - radar.y) * 180 / Math.PI;
  const offset = ((bearing - radar.heading + 180) % 360 + 360) % 360 - 180;
  return {
    distance,
    bearing,
    outsideAngle: distance > EPS && Math.abs(offset) > radar.fov / 2 + EPS,
    outsideRange: distance > radar.range + EPS
  };
}

// src/config.ts
var defaultBounds = { x_min: -8, x_max: 8, y_min: 0, y_max: 8 };
var defaultCoverage = { x: 0, y: 0, heading: 0, fov: "auto", range: 8 };
var defaultRadar = { ...defaultCoverage, follow_installation_angle: true };
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isList(value) {
  return Array.isArray(value);
}
function optionalString(value) {
  return value === void 0 || typeof value === "string";
}
function validateBounds(value) {
  if (!isRecord(value)) throw new Error("bounds must be an object.");
  const b = { ...defaultBounds, ...value };
  if (!Object.values(b).every(Number.isFinite) || b.x_min >= b.x_max || b.y_min >= b.y_max)
    throw new Error("Map bounds must be finite, increasing numbers.");
}
function validateRadar(value) {
  if (!isRecord(value)) throw new Error("radar must be an object.");
  const radar = { ...defaultRadar, ...value };
  if (![radar.x, radar.y, radar.heading, radar.range].every(Number.isFinite) || radar.fov !== "auto" && (!Number.isFinite(radar.fov) || radar.fov <= 0 || radar.fov >= 360) || radar.range <= 0)
    throw new Error(
      "Radar position/heading must be finite; fov must be auto or between 0 and 360 degrees and range must be positive."
    );
  if (typeof radar.follow_installation_angle !== "boolean")
    throw new Error("radar.follow_installation_angle must be true or false.");
  for (const key of ["angle_entity", "range_entity"]) {
    const id = value[key];
    if (id !== void 0 && (typeof id !== "string" || !/^(number|input_number|sensor)\.[a-z0-9_]+$/.test(id)))
      throw new Error(`radar.${key} must be a number, input_number, or sensor entity ID.`);
  }
}
function validateZone(zone) {
  if (!isRecord(zone) || typeof zone.name !== "string" || !zone.name.trim())
    throw new Error("Each zone needs a name.");
  if (zone.type !== void 0 && zone.type !== "detection" && zone.type !== "exclusion")
    throw new Error("Zone type must be detection or exclusion.");
  if (zone.entity !== void 0 && (typeof zone.entity !== "string" || !/^(text|input_text)\.[a-z0-9_]+$/.test(zone.entity)))
    throw new Error("Polygon entity must use the text or input_text domain.");
  if (zone.format !== void 0 && zone.format !== "json" && zone.format !== "native")
    throw new Error("Polygon format must be json or native.");
  const slot = nativePolygonSlot(zone.entity);
  if (slot && zone.type && slot.type !== zone.type)
    throw new Error("Zone type must match its native detection/exclusion entity.");
  if (slot && zone.format === "json")
    throw new Error("Native firmware polygon entities require format: native.");
  const limit = zone.max_vertices;
  if (limit !== void 0 && (typeof limit !== "number" || !Number.isInteger(limit) || limit < 3 || limit > 256))
    throw new Error("max_vertices must be an integer from 3 to 256.");
  if (zone.points !== void 0) {
    if (!isList(zone.points)) throw new Error("Zone points must be an array.");
    if (!zone.points.every(isPoint))
      throw new Error(`${zone.name}: Each vertex must contain two finite numbers.`);
  }
}
function validTarget(target) {
  if (!isRecord(target) || !optionalString(target.name) || !optionalString(target.active))
    return false;
  const { x, y, distance, scale } = target;
  return (scale === void 0 || scale === 1 || scale === 0.01 || scale === 1e-3) && (typeof x === "string" && typeof y === "string" && distance === void 0 || typeof distance === "string" && x === void 0 && y === void 0);
}
function validSignal(signal) {
  const id = isRecord(signal) && optionalString(signal.name) ? signal.entity : signal;
  return typeof id === "string" && /^(binary_sensor|input_boolean)\.[a-z0-9_]+$/.test(id);
}
function validateConfig(config) {
  if (!isRecord(config)) throw new Error("Card configuration must be an object.");
  if (!optionalString(config.type) || !optionalString(config.title))
    throw new Error("Card type and title must be strings.");
  const { entity_prefix, polygon_mode_entity, entities: entities2, targets, presence_entities } = config;
  if (entity_prefix !== void 0 && (typeof entity_prefix !== "string" || !/^[a-z0-9_]*$/.test(entity_prefix)))
    throw new Error("entity_prefix must contain only lowercase letters, digits, and underscores.");
  if (polygon_mode_entity !== void 0 && (typeof polygon_mode_entity !== "string" || !/^switch\.[a-z0-9_]+$/.test(polygon_mode_entity)))
    throw new Error("polygon_mode_entity must be a switch entity ID.");
  if (entities2 !== void 0 && (!isList(entities2) || !entities2.every((id) => typeof id === "string" && id.includes("."))))
    throw new Error("entities must be a list of entity IDs.");
  if (config.radar !== void 0) validateRadar(config.radar);
  if (config.bounds !== void 0) validateBounds(config.bounds);
  const bounds = { ...defaultBounds, ...config.bounds };
  if (config.zones !== void 0) {
    if (!isList(config.zones)) throw new Error("zones must be a list.");
    for (const zone of config.zones) {
      validateZone(zone);
      if (zone.points?.length) {
        const error = validatePolygon(zone.points, bounds, polygonLimit(zone));
        if (error) throw new Error(`${zone.name}: ${error}`);
      }
    }
  }
  if (targets != null && (!isList(targets) || !targets.every(validTarget)))
    throw new Error("targets need either x/y or distance entity IDs and scale 1, 0.01, or 0.001.");
  if (presence_entities != null && (!isList(presence_entities) || !presence_entities.every(validSignal)))
    throw new Error(
      "presence_entities must list binary_sensor/input_boolean IDs or objects with an entity ID and optional name."
    );
}
function normalizeConfig(config) {
  validateConfig(config);
  return {
    title: "Everything Presence",
    ...config,
    radar: { ...defaultRadar, ...config.radar },
    bounds: { ...defaultBounds, ...config.bounds },
    zones: structuredClone(config.zones ?? []).map((zone) => ({
      ...zone,
      type: zone.type ?? nativePolygonSlot(zone.entity)?.type ?? "detection"
    }))
  };
}

// src/discovery.ts
function nativeSlots(config, deviceIds) {
  const configured = config.zones.flatMap(
    (z) => z.entity && polygonFormat(z) === "native" ? [z.entity] : []
  );
  const ids = /* @__PURE__ */ new Set([...configured, ...deviceIds.filter((id) => nativePolygonSlot(id))]);
  return [...ids].map((entity) => {
    const configuredZone = config.zones.find((z) => z.entity === entity);
    const slot = nativePolygonSlot(entity);
    return {
      entity,
      type: slot?.type ?? configuredZone?.type ?? "detection",
      slot: slot?.slot ?? 99,
      format: "native",
      name: `${slot?.type === "exclusion" || configuredZone?.type === "exclusion" ? "Exclusion" : "Zone"} ${slot?.slot ?? "custom"}`
    };
  }).sort(
    (a, b) => a.type.localeCompare(b.type) || a.slot - b.slot || a.entity.localeCompare(b.entity)
  );
}
function targetsFor(config, states) {
  if (config.targets) return config.targets;
  const prefix = config.entity_prefix;
  if (!prefix) return [];
  const targets = [1, 2, 3].flatMap((slot) => {
    const stems = [
      `target_${slot}`,
      `target${slot}`,
      `ld2450_target_${slot}`,
      `tracking_target_${slot}`
    ];
    const stem = stems.find(
      (s) => states[`sensor.${prefix}_${s}_x`] || states[`sensor.${prefix}_${s}_y`]
    );
    const active = stems.flatMap((s) => [
      `binary_sensor.${prefix}_${s}_active`,
      `binary_sensor.${prefix}_${s}_presence`,
      `binary_sensor.${prefix}_${s}_present`
    ]).find((id) => states[id]);
    if (!stem && !active) return [];
    const base = stem ?? `target_${slot}`;
    const x = `sensor.${prefix}_${base}_x`, y = `sensor.${prefix}_${base}_y`;
    const target = {
      name: `Target ${slot}`,
      slot,
      x,
      y,
      active: active ?? `binary_sensor.${prefix}_${base}_active`
    };
    const xScale = unitScale(states[x]), yScale = unitScale(states[y]);
    if (!states[x] || !states[y]) {
      target.coordinateError = "X/Y entities missing; enable target position reporting or configure targets manually";
    } else if (!xScale || !yScale) {
      target.coordinateError = "X/Y units must be m, cm or mm; configure targets with an explicit scale for other metadata";
    } else {
      target.xScale = xScale;
      target.yScale = yScale;
    }
    return [target];
  });
  if (targets.length) return targets;
  const distance = `sensor.${prefix}_mmwave_target_distance`;
  const scale = unitScale(states[distance]);
  if (!scale) return [];
  return [
    { name: "EP1 target distance", distance, active: `binary_sensor.${prefix}_mmwave`, scale }
  ];
}
function presenceSignals(config, states, targets) {
  if (config.presence_entities)
    return config.presence_entities.map((s) => typeof s === "string" ? { entity: s } : s);
  const signals = [], prefix = config.entity_prefix;
  const groups = [
    ["Overall occupancy", ["occupancy"]],
    ["mmWave presence", ["mmwave_presence", "mmwave"]],
    ["Static presence", ["static_presence"]],
    ["Tracking presence", ["tracking_presence", "target_presence"]],
    ["PIR motion", ["motion", "pir"]],
    ...[1, 2, 3].map((i) => [
      `Target ${i}`,
      [`target_${i}_active`, `target_${i}_presence`, `target_${i}_present`, `target${i}_active`]
    ])
  ];
  if (prefix)
    for (const [name, suffixes] of groups) {
      const entity = suffixes.map((s) => `binary_sensor.${prefix}_${s}`).find((id) => states[id]);
      if (entity) signals.push({ name, entity });
    }
  for (const [i, t] of targets.entries()) {
    if (t.active && !signals.some((s) => s.entity === t.active))
      signals.push({ name: t.name ?? `Target ${i + 1}`, entity: t.active });
  }
  return signals;
}
function discover(config, states) {
  const prefix = config.entity_prefix;
  function find(domain, suffixes) {
    if (!prefix) return void 0;
    return suffixes.map((s) => `${domain}.${prefix}_${s}`).find((id) => states[id]);
  }
  const deviceIds = prefix ? Object.keys(states).filter((id) => id.split(".")[1]?.startsWith(`${prefix}_`)) : [];
  const slots = nativeSlots(config, deviceIds);
  const targets = targetsFor(config, states);
  const signals = presenceSignals(config, states, targets);
  const mode = config.polygon_mode_entity ?? find("switch", [
    "polygon_zones",
    "polygon_mode",
    "ld2450_polygon_zones",
    "ld2450_polygon_mode"
  ]);
  const range = config.radar.range_entity ?? find("number", [
    "tracking_detection_range",
    "tracking_max_distance",
    "ld2450_max_distance",
    "max_distance",
    "mmwave_max_distance",
    "mmwave_maximum_distance",
    "mmwave_distance_max",
    "mmwave_distance"
  ]);
  const angle = config.radar.follow_installation_angle ? config.radar.angle_entity ?? find("number", [
    "tracking_sensor_angle",
    "ld2450_installation_angle",
    "tracking_installation_angle",
    "installation_angle"
  ]) : void 0;
  const watched = [
    ...config.entities ?? [],
    ...deviceIds,
    ...config.zones.map((z) => z.entity),
    range,
    angle,
    mode,
    ...signals.map((s) => s.entity)
  ];
  const ids = [...new Set(watched.filter((id) => id !== void 0))].sort();
  return { slots, targets, signals, mode, range, angle, ids };
}

// src/dom.ts
var entities = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};
function esc(value) {
  return (value ?? "").replace(/[&<>"']/g, (match) => entities[match] ?? match);
}
function errorMessage(error) {
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return String(error);
}

// src/styles.ts
var sharedStyles = (
  /* css */
  `
  :host {
    display: block;
    color: var(--primary-text-color, #e7edf4);
    font: 14px var(--paper-font-body1_-_font-family, system-ui);
  }
  * { box-sizing: border-box; }
  small, .muted { color: var(--secondary-text-color, #9aaabd); font-size: 12px; }
  .error { color: var(--error-color, #ff9c9c); }

  button, input, select, textarea { font: inherit; color: inherit; }
  button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible {
    outline: 2px solid var(--primary-color, #63d8ba);
    outline-offset: 2px;
  }
  input, select, textarea {
    background: var(--input-fill-color, var(--secondary-background-color, #202d3b));
    border: 1px solid var(--divider-color, #354456);
    border-radius: 8px;
    padding: 9px;
    min-width: 0;
    max-width: 100%;
  }
  textarea { width: 100%; resize: vertical; font: 12px ui-monospace, monospace; }
`
);
var editorStyles = (
  /* css */
  `
  ${sharedStyles}
  label { display: block; margin: 16px 0; }
  label input { display: block; width: 100%; margin-top: 6px; }
  textarea { margin-top: 6px; }
  p { line-height: 1.6; }
`
);
var styles = (
  /* css */
  `
  ${sharedStyles}
  ha-card {
    display: block;
    overflow: hidden;
    background: var(--ha-card-background, var(--card-background-color, #151e2a));
    border: 1px solid var(--divider-color, #2a3746);
    border-radius: var(--ha-card-border-radius, 20px);
  }
  header {
    padding: 22px 24px 16px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  h2 { font-size: 19px; margin: 0 0 4px; font-weight: 650; }
  .badge {
    background: var(--secondary-background-color, #202e3c);
    padding: 6px 10px;
    border-radius: 20px;
    font-size: 11px;
    color: var(--primary-color, #63d8ba);
  }
  .body { padding: 20px 24px 24px; }
  .note {
    padding: 12px 14px;
    border-radius: 10px;
    background: var(--secondary-background-color, #202d3b);
    font-size: 12px;
    line-height: 1.6;
    margin-bottom: 16px;
  }
  .message {
    padding: 12px 24px;
    border-top: 1px solid var(--divider-color, #2a3746);
    white-space: pre-wrap;
    font-size: 13px;
  }

  button {
    cursor: pointer;
    background: var(--secondary-background-color, #243243);
    border: 1px solid var(--divider-color, #354456);
    border-radius: 9px;
    padding: 9px 12px;
  }
  button:hover { filter: brightness(1.13); }
  button:disabled { opacity: 0.45; cursor: default; }
  button.primary {
    background: var(--primary-color, #63d8ba);
    color: var(--text-primary-color, #10231f);
    border-color: transparent;
  }
  button.link { background: none; border: 0; padding: 0; text-align: left; }
  .toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 12px 0; }
  .toolbar select { flex: 1; min-width: 110px; }

  .radar-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 160px;
    gap: 14px;
    align-items: start;
  }
  .radar-plot { min-width: 0; }
  svg {
    display: block;
    width: 100%;
    max-height: 460px;
    aspect-ratio: 1;
    background: var(--secondary-background-color, #111d29);
    border-radius: 12px;
    touch-action: none;
    user-select: none;
  }
  svg polygon { vector-effect: non-scaling-stroke; }
  svg circle.vertex {
    cursor: grab;
    fill: var(--primary-color, #63d8ba);
    stroke: #fff;
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }
  .legend {
    display: flex;
    justify-content: space-between;
    margin-top: 8px;
    font-size: 11px;
    color: var(--secondary-text-color, #9aaabd);
  }

  .presence-panel {
    padding: 12px;
    background: var(--secondary-background-color, #202d3b);
    border-radius: 12px;
  }
  .presence-panel h3 { font-size: 13px; margin: 0 0 12px; }
  .signal {
    display: flex;
    flex-direction: column;
    align-items: start;
    gap: 6px;
    padding: 9px 0;
    border-bottom: 1px solid var(--divider-color, #2a3746);
  }
  .signal:last-child { border-bottom: 0; }
  .signal button { font-size: 12px; overflow-wrap: anywhere; }
  .signal-state { font-size: 11px; display: flex; gap: 6px; align-items: center; }
  .signal-state:before {
    content: "";
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: currentColor;
  }
  .signal-state.detected { color: var(--primary-color, #63d8ba); }
  .signal-state.clear { color: var(--secondary-text-color, #9aaabd); }
  .signal-state.unknown { color: #e7a85a; }

  .write-target { display: flex; align-items: center; gap: 10px; padding: 12px 0; }
  .write-target code {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: 11px ui-monospace, monospace;
  }
  .write-target button { flex-shrink: 0; font-size: 12px; }
  .write-target > .muted { max-width: 110px; }

  input[type=number] { width: 100px; }
  .vertices { max-height: 200px; overflow: auto; margin-top: 12px; }
  .vertex-row { display: flex; align-items: center; gap: 8px; padding: 6px 0; }
  .vertex-row label { flex: 1; }
  .vertex-row input { width: 100%; }
  .vertex-row span { width: 20px; }

  @media (max-width: 600px) {
    .radar-layout { grid-template-columns: 1fr; }
    .signal-list {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
      gap: 0 12px;
    }
  }

  @media (max-width: 420px) {
    header { padding: 18px 16px 12px; }
    .body { padding: 16px; }
    .vertex-row { gap: 4px; }
  }
`
);

// src/editor.ts
function json(value) {
  return esc(JSON.stringify(value, null, 2));
}
function readField(key, value) {
  if (key === "entities") return value.split(/[\s,]+/).filter(Boolean);
  if (key === "title" || key === "entity_prefix") return value;
  return JSON.parse(value);
}
var EverythingPresenceCardEditor = class extends HTMLElement {
  root = this.attachShadow({ mode: "open" });
  config = {};
  hass;
  constructor() {
    super();
    this.root.addEventListener("change", ({ target }) => {
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
      const key = target.dataset.key;
      const alert = this.root.querySelector('[role="alert"]');
      if (!key || !alert) return;
      try {
        const next = {
          ...structuredClone(this.config),
          [key]: readField(key, target.value)
        };
        validateConfig(next);
        this.config = next;
        alert.textContent = "";
        this.dispatchEvent(
          new CustomEvent("config-changed", {
            bubbles: true,
            composed: true,
            detail: { config: next }
          })
        );
      } catch (error) {
        alert.textContent = errorMessage(error);
      }
    });
  }
  setConfig(value) {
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
};

// src/radar.ts
function reading(state, scale = 1) {
  if (!state || !available(state) || !state.state.trim()) return void 0;
  const n = Number(state.state);
  return Number.isFinite(n) ? n * scale : void 0;
}
function coverage(config, entities2, states) {
  const { targets, slots, angle, range } = entities2;
  const tracking = targets.some((t) => t.x && t.y) || slots.length > 0;
  const fov = config.fov === "auto" ? tracking ? 120 : 90 : config.fov;
  const notes = [
    config.fov !== "auto" ? `Manual field of view: ${fov}°.` : tracking ? "Nominal LD2450 horizontal field of view: 120°." : "Sensor type unknown; using schematic 90° field of view."
  ];
  const radar = { ...config, fov };
  if (angle) {
    const state2 = states[angle];
    const degrees = reading(state2);
    if (state2 && degrees !== void 0 && ["°", "º", "deg", "degrees"].includes(state2.attributes.unit_of_measurement ?? "")) {
      radar.heading += degrees;
      notes.push(
        `Cone follows ${angle} (${state2.state}°); reported coordinates are already rotated by the firmware.`
      );
    } else {
      notes.push(
        `Installation angle unavailable or has unsupported units; using manual heading ${config.heading}°.`
      );
    }
  }
  const state = range ? states[range] : void 0;
  const scale = unitScale(state);
  const distance = scale && reading(state, scale);
  if (state && distance !== void 0 && distance >= 0) {
    radar.range = distance;
    notes.push(`Range follows ${range} (${state.state} ${state.attributes.unit_of_measurement}).`);
  } else {
    notes.push(
      range ? `Cannot read a valid Max Distance in m, cm or mm from ${range}; showing manual fallback ${radar.range} m.` : `No Max Distance entity found; showing manual range ${radar.range} m.`
    );
  }
  return { radar, description: notes.join(" ") };
}
function targetMarker(target, index, states, bounds, radar, projection) {
  const name = target.name ?? `Target ${index + 1}`;
  const diagnostic = (text) => ({ label: `${name}: ${text}`, marker: "" });
  if (target.active) {
    const signal = states[target.active]?.state;
    if (signal === "off") return diagnostic("clear");
    if (!signal)
      return diagnostic(
        "active entity missing; enable target-active reporting or configure its entity"
      );
    if (signal !== "on") return diagnostic(`active signal ${signal}`);
  }
  if (target.coordinateError) return diagnostic(target.coordinateError);
  if (target.distance !== void 0) {
    const distance = reading(states[target.distance], target.scale);
    if (distance === void 0 || distance < 0) return diagnostic("distance unavailable");
    const result2 = diagnostic(`${Number(distance.toFixed(3))} m · bearing unknown`);
    if (distance > 0) {
      result2.marker = `<path data-range-target="${index}" d="${radarArc(radar, distance, projection)}"
        fill="none" stroke="#f6bb63" stroke-width="4" stroke-dasharray="8 4"><title>${esc(result2.label)}</title></path>`;
    }
    return result2;
  }
  const x = reading(states[target.x], target.xScale ?? target.scale);
  const y = reading(states[target.y], target.yScale ?? target.scale);
  if (x === void 0 || y === void 0) return diagnostic("coordinates unavailable");
  const notes = [`X ${Number(x.toFixed(3))}, Y ${Number(y.toFixed(3))} m`];
  const outside = x < bounds.x_min || x > bounds.x_max || y < bounds.y_min || y > bounds.y_max;
  const { outsideAngle, outsideRange } = targetCoverage(x, y, radar);
  if (outside) notes.push("outside map");
  if (outsideAngle) notes.push("outside nominal cone angle");
  if (outsideRange) notes.push("beyond drawn range");
  const result = diagnostic(notes.join(" · "));
  if (outside) return result;
  const color = ["#f6bb63", "#79bcff", "#d4a0ff"][((target.slot ?? index + 1) - 1) % 3];
  const cx = projection.sx(x);
  const cy = projection.sy(y);
  result.marker = `<g data-xy-target="${index}" data-target-name="${esc(name)}">
    <circle cx="${cx}" cy="${cy}" r="7" fill="${color}" stroke="#fff" stroke-width="1"><title>${esc(result.label)}</title></circle>
    <text x="${cx + 11}" y="${cy - 8}" fill="${color}" font-size="11">${esc(name)}</text>
  </g>`;
  return result;
}
function vertices(points, { sx, sy }) {
  return points.map(([x, y]) => `${sx(x)},${sy(y)}`).join(" ");
}
function zoneOverlay(view, index, projection) {
  const { zone, points, draft, loadError } = view;
  if (loadError && !draft) return "";
  const exclusion = zone.type === "exclusion";
  const color = exclusion ? "#fa8e94" : "#63d8ba";
  return `<polygon data-zone-overlay="${index}" points="${vertices(points, projection)}" fill="${color}15"
    stroke="${color}" stroke-width="1.5" ${exclusion ? 'stroke-dasharray="6 4"' : ""}>
    <title>${esc(zone.name)} · ${zone.type}${zone.entity ? "" : " · draft"}</title>
  </polygon>`;
}
function cone(radar, description, projection) {
  if (radar.range <= 0) return "";
  const edge = radarArc(radar, radar.range, projection);
  const rings = [0.25, 0.5, 0.75].map(
    (fraction) => `<path d="${radarArc(radar, radar.range * fraction, projection)}" fill="none" stroke="#63d8ba" stroke-opacity=".18"/>`
  ).join("");
  return `<path data-coverage d="${edge} L ${projection.sx(radar.x)} ${projection.sy(radar.y)} Z" fill="#63d8ba12" stroke="#63d8ba" stroke-opacity=".45">
    <title>${esc(description)}</title>
  </path>${rings}`;
}
function radarPlot(config, entities2, states, zones, selected, invalid) {
  const { radar, description } = coverage(config.radar, entities2, states);
  const projection = mapProjection(config.bounds);
  const { sx, sy, height, viewHeight, scale } = projection;
  const origin = `x="${MAP_PADDING}" y="${MAP_PADDING}"`;
  const plot = `${origin} width="${PLOT_WIDTH}" height="${height}"`;
  const targets = entities2.targets.map(
    (target, i) => targetMarker(target, i, states, config.bounds, radar, projection)
  );
  const labels = targets.map((t) => t.label).join("; ");
  const overlays = zones.map((view, i) => i === selected ? "" : zoneOverlay(view, i, projection)).join("");
  const current = zones[selected];
  const points = current?.points ?? [];
  const exclusion = current?.zone.type === "exclusion";
  const color = exclusion ? "#fa8e94" : invalid ? "#e7a85a" : "#63d8ba";
  const handles = points.map(
    ([x, y], i) => `<circle class="vertex" data-vertex="${i}" cx="${sx(x)}" cy="${sy(y)}" r="5">
      <title>Vertex ${i + 1}: ${x}, ${y} m</title>
    </circle>`
  ).join("");
  return `<div class="radar-plot">
    <svg aria-describedby="target-diagnostics" viewBox="0 0 ${MAP_WIDTH} ${viewHeight}" style="aspect-ratio:${MAP_WIDTH}/${viewHeight}"
      role="img" aria-label="Radar coverage, targets and polygon map. Use coordinate inputs below for keyboard editing.">
      <desc id="target-diagnostics">${esc(labels)}</desc>
      <defs>
        <pattern id="grid" width="${scale}" height="${scale}" ${origin} patternUnits="userSpaceOnUse">
          <path d="M ${scale} 0 L 0 0 0 ${scale}" fill="none" stroke="currentColor" opacity=".10"/>
        </pattern>
        <clipPath id="map-clip"><rect ${plot}/></clipPath>
      </defs>
      <rect ${plot} fill="url(#grid)" stroke="currentColor" stroke-opacity=".15"/>
      <g clip-path="url(#map-clip)">
        ${cone(radar, description, projection)}
        ${overlays}
        <polygon data-selected-zone points="${vertices(points, projection)}" fill="${color}25" stroke="${color}" stroke-width="2" ${exclusion ? 'stroke-dasharray="6 4"' : ""}/>
        ${handles}
        ${targets.map((t) => t.marker).join("")}
        <circle data-radar cx="${sx(radar.x)}" cy="${sy(radar.y)}" r="5" fill="#63d8ba"><title>Sensor position · configured</title></circle>
      </g>
      <text x="${MAP_PADDING}" y="16" fill="currentColor" font-size="11" opacity=".6">Y ↑ · 1 m grid · ${radar.fov}° / ${radar.range} m configured</text>
      <text x="345" y="${viewHeight - 5}" fill="currentColor" font-size="11" opacity=".6">X →</text>
    </svg>
    <div class="legend"><span>Green: detection · Red dashed: exclusion · Coloured dots: targets · Gold arcs: distance</span></div>
  </div>`;
}

// src/zones.ts
function assignSlots(zones, slots, states, drafts) {
  const claimed = new Set(zones.map((zone) => zone.entity));
  for (const zone of zones) {
    if (zone.entity || zone.format === "json") continue;
    const slot = slots.find(({ entity, type }) => {
      const value = states[entity]?.state.trim();
      return type === zone.type && !claimed.has(entity) && (value === "" || value === "unknown");
    });
    if (!slot) continue;
    zone.entity = slot.entity;
    zone.format = "native";
    claimed.add(slot.entity);
    const source = states[slot.entity]?.state;
    const draft = drafts.get(zone);
    if (draft) draft.source = source;
    else if (zone.points?.length) drafts.set(zone, { points: zone.points, source });
  }
  for (const slot of slots) {
    if (!claimed.has(slot.entity)) zones.push({ ...slot, max_vertices: polygonLimit(slot) });
  }
}
function syncZone(zone, states, drafts) {
  const state = zone.entity ? states[zone.entity] : void 0;
  let draft = drafts.get(zone);
  if (draft?.awaiting !== void 0 && draft.awaiting === state?.state) {
    drafts.delete(zone);
    draft = void 0;
  }
  let points = zone.points ?? [];
  let loadError = "";
  if (state && polygonAvailable(zone, state)) {
    try {
      points = reportedPolygon(zone, state);
    } catch {
      loadError = polygonFormat(zone) === "json" ? "The polygon entity is not a JSON array of [x, y] vertices. Check its firmware format before writing." : "The polygon entity is not a native x:y;x:y string in millimetres.";
    }
  }
  return { zone, state, draft, points: draft?.points ?? points, loadError };
}
function planWrite(view, shapeError, modeOff) {
  const { zone, state, draft, points, loadError } = view;
  const id = zone.entity;
  if (loadError) return { error: loadError };
  if (!id)
    return {
      error: "No device polygon slot mapped. Enable the device's Polygon Zone/Exclusion text entities and check the entity prefix, or set this zone's entity and format in the card editor."
    };
  if (!state)
    return {
      error: `Polygon entity ${id} is not in Home Assistant's loaded states. Check the zone's entity mapping in the card editor; disabled entities are not loaded.`
    };
  if (state.state === "unavailable")
    return {
      error: `Polygon entity ${id} exists, but Home Assistant reports unavailable. Open its entity details to check its connection.`
    };
  if (!polygonAvailable(zone, state))
    return { error: `Polygon entity ${id} exists, but its state is ${state.state}.` };
  if (draft && draft.source !== state.state)
    return {
      error: "The device polygon changed while you were editing. Export your draft or reload before writing."
    };
  if (shapeError) return !draft && !points.length ? {} : { error: shapeError };
  try {
    const format = polygonFormat(zone);
    const value = encodePolygon(points, format);
    const call = settingService(id, value, state, { initializeText: format === "native" });
    if (modeOff)
      return {
        error: "Enable polygon mode before writing. This switches the device from rectangular to polygon zones."
      };
    if (!draft || draft.awaiting !== void 0) return {};
    return { write: { call, value } };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}
function zoneControls(view, bounds, switchId, states) {
  const mode = polygonFormat(view.zone) === "native" ? switchId : void 0;
  const enable = mode && states[mode]?.state !== "on" ? mode : void 0;
  const limit = polygonLimit(view.zone);
  const shapeError = validatePolygon(view.points, bounds, limit);
  return { enable, limit, invalid: !!shapeError, ...planWrite(view, shapeError, !!enable) };
}

// src/everything-presence-card.ts
var presenceLabels = {
  on: "Detected",
  off: "Clear",
  unknown: "Unknown",
  unavailable: "Unavailable"
};
var EverythingPresenceCard = class extends HTMLElement {
  root = this.attachShadow({ mode: "open" });
  drafts = /* @__PURE__ */ new Map();
  config = normalizeConfig({});
  entities = discover(this.config, {});
  ha;
  signature = "";
  selected = 0;
  current;
  drawing = false;
  drag;
  exported = "";
  pending = false;
  error = "";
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
        this.drag = void 0;
        this.render();
      });
    }
  }
  static getConfigElement() {
    return document.createElement("everything-presence-card-editor");
  }
  static getStubConfig() {
    return {
      title: "Everything Presence",
      entity_prefix: "everything_presence_one",
      zones: [{ name: "Zone 1", points: [] }]
    };
  }
  getCardSize() {
    return 10;
  }
  getGridOptions() {
    return { columns: 12, rows: "auto", min_columns: 6 };
  }
  setConfig(config) {
    this.config = normalizeConfig(config);
    this.drafts.clear();
    this.refreshEntities();
    this.selectZone(0);
  }
  get states() {
    return this.ha?.states ?? {};
  }
  set hass(hass) {
    const previous = this.ha;
    this.ha = hass;
    this.refreshEntities();
    if (this.drag || this.pending || this.root.activeElement?.matches("input,select,textarea"))
      return;
    const { ids, targets } = this.entities;
    const signature = JSON.stringify([
      ids,
      targets.map(
        ({ x, y, distance, active }) => [x, y, distance, active].map((id) => id && hass.states[id])
      )
    ]);
    if (signature === this.signature && ids.every((id) => previous?.states[id] === hass.states[id]))
      return;
    this.signature = signature;
    this.render();
  }
  refreshEntities() {
    this.entities = discover(this.config, this.states);
    if (this.ha) assignSlots(this.config.zones, this.entities.slots, this.states, this.drafts);
  }
  selectZone(index) {
    this.selected = index;
    this.drawing = false;
    this.drag = void 0;
    this.exported = "";
    this.error = "";
    this.render();
  }
  edit(points) {
    if (!this.current) return;
    const { zone, draft, state } = this.current;
    this.drafts.set(zone, { ...draft ?? { source: state?.state }, points });
    this.exported = "";
    this.error = "";
  }
  render() {
    const { states, entities: entities2, config, selected } = this;
    const zones = config.zones.map((zone) => syncZone(zone, states, this.drafts));
    const current = zones[selected];
    this.current = current;
    const controls = current && zoneControls(current, config.bounds, entities2.mode, states);
    this.root.innerHTML = `<style>${styles}</style>
      <ha-card>
        <header>
          <div><h2>${esc(config.title)}</h2><small>Polygon zones · Live presence</small></div>
          <span class="badge">${entities2.ids.length} entities</span>
        </header>
        <div class="body">
          ${current ? this.toolbar(zones, current, controls?.enable) : ""}
          <div class="radar-layout">
            ${radarPlot(config, entities2, states, zones, selected, controls?.invalid ?? true)}
            ${this.presencePanel()}
          </div>
          ${current && controls ? this.zoneFields(current, controls) : '<p class="muted">No polygon slots found. Check the device prefix and enable its polygon entities.</p>'}
        </div>
        ${this.error ? `<div role="alert" class="message error">${esc(this.error)}</div>` : ""}
      </ha-card>`;
  }
  presencePanel() {
    const signals = this.entities.signals.map(({ entity, name }) => {
      const state = this.states[entity];
      const status = state ? presenceLabels[state.state] ?? "Unknown" : "Not found";
      const color = state?.state === "on" ? "detected" : state?.state === "off" ? "clear" : "unknown";
      return `<div class="signal" data-presence="${esc(entity)}">
        <button class="link" data-more="${esc(entity)}">${esc(name ?? state?.attributes.friendly_name ?? entity)}</button>
        <span class="signal-state ${color}">${status}</span>
      </div>`;
    });
    return `<aside class="presence-panel" aria-label="Presence detection signals">
      <h3>Presence signals</h3>
      <div class="signal-list" aria-live="polite">${signals.join("") || '<p class="muted">No presence signals found. Set an entity prefix or presence_entities.</p>'}</div>
    </aside>`;
  }
  toolbar(zones, current, enable) {
    const mode = enable ? `<div class="note">Polygon mode is off.
      <button data-action="enable-polygons" ${available(this.states[enable]) ? "" : "disabled"}>Enable polygon mode</button>
    </div>` : "";
    const options = zones.map(
      ({ zone, draft }, i) => `<option value="${i}" ${i === this.selected ? "selected" : ""}>${esc(zone.name)} · ${zone.type}${draft ? " •" : ""}</option>`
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
  zoneFields({ zone, points }, controls) {
    const bounds = this.config.bounds;
    const entity = esc(zone.entity ?? "Not mapped");
    const rows = points.map(
      ([x, y], i) => `<div class="vertex-row">
      <span>${i + 1}</span>
      <label><small>X (m)</small><input type="number" step="0.01" aria-label="Vertex ${i + 1} X" data-coordinate="${i},0" value="${x}"></label>
      <label><small>Y (m)</small><input type="number" step="0.01" aria-label="Vertex ${i + 1} Y" data-coordinate="${i},1" value="${y}"></label>
      <button data-remove="${i}" aria-label="Remove vertex ${i + 1}">×</button>
    </div>`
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
      ${this.exported ? `<label><small>Points (metres)</small><textarea readonly rows="4">${esc(this.exported)}</textarea></label>
        <label><small>Zone configuration (copy into the editor's zones array; includes its type)</small><textarea readonly rows="5">${esc(JSON.stringify({ ...zone, points }, null, 2))}</textarea></label>` : ""}`;
  }
  async submit(action) {
    if (!this.ha || !this.current) return;
    const view = syncZone(this.current.zone, this.states, this.drafts);
    const { enable, write } = zoneControls(
      view,
      this.config.bounds,
      this.entities.mode,
      this.states
    );
    try {
      let call;
      if (action === "save") {
        if (!write || !view.draft) return;
        view.draft.awaiting = write.value;
        call = write.call;
      } else {
        if (!enable) return;
        call = settingService(enable, void 0, this.states[enable]);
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
  handleClick({ target }) {
    if (!(target instanceof Element) || this.pending) return;
    const button = target.closest("button");
    if (!button || button.disabled) return;
    const { more, remove, action } = button.dataset;
    if (more) {
      this.dispatchEvent(
        new CustomEvent("hass-more-info", {
          bubbles: true,
          composed: true,
          detail: { entityId: more }
        })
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
        if (remove === void 0) return;
        this.edit(points.filter((_, i) => i !== Number(remove)));
    }
    this.render();
  }
  handleChange({ target }) {
    if (this.pending) return;
    if (target instanceof HTMLSelectElement && target.hasAttribute("data-zone")) {
      this.selectZone(Number(target.value));
      return;
    }
    if (!(target instanceof HTMLInputElement) || !target.dataset.coordinate || !this.current)
      return;
    const [index, axis] = target.dataset.coordinate.split(",").map(Number);
    const points = structuredClone(this.current.points);
    const vertex = index === void 0 ? void 0 : points[index];
    if (vertex && (axis === 0 || axis === 1) && Number.isFinite(target.valueAsNumber)) {
      vertex[axis] = target.valueAsNumber;
      this.edit(points);
    }
    this.render();
  }
  mapPoint(event) {
    const matrix = this.root.querySelector("svg")?.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const b = this.config.bounds;
    const { scale } = mapProjection(b);
    const clamp = (n, min, max) => Number(Math.max(min, Math.min(max, n)).toFixed(2));
    return [
      clamp(b.x_min + (point.x - MAP_PADDING) / scale, b.x_min, b.x_max),
      clamp(b.y_max - (point.y - MAP_PADDING) / scale, b.y_min, b.y_max)
    ];
  }
  pointerDown(event) {
    if (this.pending || !this.current || event.button !== 0 || !(event.target instanceof SVGElement))
      return;
    const svg = event.target.closest("svg");
    if (!svg) return;
    if (this.drawing) {
      const { zone, points } = this.current;
      const point = this.mapPoint(event);
      if (point && points.length < polygonLimit(zone)) this.edit([...points, point]);
      this.render();
    } else if (event.target.dataset.vertex !== void 0) {
      this.drag = { vertex: Number(event.target.dataset.vertex), pointer: event.pointerId };
      svg.setPointerCapture(event.pointerId);
      event.preventDefault();
    }
  }
  pointerMove(event) {
    if (!this.current || this.drag?.pointer !== event.pointerId) return;
    const point = this.mapPoint(event);
    if (!point) return;
    const { vertex } = this.drag;
    const points = this.current.points.slice();
    points[vertex] = point;
    this.edit(points);
    const projection = mapProjection(this.config.bounds);
    const circle = this.root.querySelector(`[data-vertex="${vertex}"]`);
    circle?.setAttribute("cx", String(projection.sx(point[0])));
    circle?.setAttribute("cy", String(projection.sy(point[1])));
    this.root.querySelector("[data-selected-zone]")?.setAttribute("points", vertices(points, projection));
  }
};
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
    preview: true
  });
export {
  EverythingPresenceCard,
  decodePolygon,
  encodePolygon,
  mapProjection,
  nativePolygonSlot,
  normalizeConfig,
  parsePolygon,
  radarArc,
  settingService,
  targetCoverage,
  validatePolygon
};

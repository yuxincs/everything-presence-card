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
function mapProjection(b) {
  const scale = 352 / (b.x_max - b.x_min);
  const height = (b.y_max - b.y_min) * scale;
  return {
    scale,
    height,
    viewHeight: height + 48,
    sx: (x) => 24 + (x - b.x_min) * scale,
    sy: (y) => 24 + (b.y_max - y) * scale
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
var defaultRadar = {
  x: 0,
  y: 0,
  heading: 0,
  fov: "auto",
  range: 8,
  follow_installation_angle: true
};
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
function nativeSlots(config, states) {
  const prefix = config.entity_prefix;
  const configured = config.zones.flatMap(
    (z) => z.entity && polygonFormat(z) === "native" ? [z.entity] : []
  );
  const ids = /* @__PURE__ */ new Set([
    ...configured,
    ...Object.keys(states).filter(
      (id) => prefix && id.startsWith(`text.${prefix}_`) && nativePolygonSlot(id)
    )
  ]);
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
  const slots = nativeSlots(config, states);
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
    ...Object.keys(states).filter((id) => prefix && id.split(".")[1]?.startsWith(`${prefix}_`)),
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
var styles = (
  /* css */
  `
  :host{display:block;color:var(--primary-text-color,#e7edf4);font:14px var(--paper-font-body1_-_font-family,system-ui)}
  *{box-sizing:border-box}ha-card{display:block;overflow:hidden;background:var(--ha-card-background,var(--card-background-color,#151e2a));border:1px solid var(--divider-color,#2a3746);border-radius:var(--ha-card-border-radius,20px)}
  header{padding:22px 24px 16px;display:flex;justify-content:space-between;align-items:center;gap:12px}h2{font-size:19px;margin:0 0 4px;font-weight:650}small,.muted{color:var(--secondary-text-color,#9aaabd);font-size:12px}.badge{background:var(--secondary-background-color,#202e3c);padding:6px 10px;border-radius:20px;font-size:11px;color:var(--primary-color,#63d8ba)}
  button,input,select,textarea{font:inherit;color:inherit}button{cursor:pointer;background:var(--secondary-background-color,#243243);border:1px solid var(--divider-color,#354456);border-radius:9px;padding:9px 12px}button:hover{filter:brightness(1.13)}button:disabled{opacity:.45;cursor:default}button.primary{background:var(--primary-color,#63d8ba);color:var(--text-primary-color,#10231f);border-color:transparent}button.link{background:none;border:0;padding:0;text-align:left}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--primary-color,#63d8ba);outline-offset:2px}
  .body{padding:20px 24px 24px}.note{padding:12px 14px;border-radius:10px;background:var(--secondary-background-color,#202d3b);font-size:12px;line-height:1.6;margin-bottom:16px}.message{padding:12px 24px;border-top:1px solid var(--divider-color,#2a3746);white-space:pre-wrap;font-size:13px}.error{color:var(--error-color,#ff9c9c)}.toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:12px 0}.toolbar select{flex:1;min-width:110px}
  input,select,textarea{background:var(--input-fill-color,var(--secondary-background-color,#202d3b));border:1px solid var(--divider-color,#354456);border-radius:8px;padding:9px;min-width:0;max-width:100%}input[type=number]{width:100px}textarea{width:100%;resize:vertical;font:12px ui-monospace,monospace}.row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:13px 0;border-bottom:1px solid var(--divider-color,#2a3746)}.row:last-child{border-bottom:0}.row .label{flex:1;min-width:0;overflow-wrap:anywhere}.row small{display:block;margin-top:4px}.control{display:flex;gap:6px;align-items:center;max-width:60%;flex-wrap:wrap}.control input[type=text]{width:150px}.value{font-variant-numeric:tabular-nums}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}.stat{background:var(--secondary-background-color,#202d3b);padding:15px;border-radius:12px}.stat strong{display:block;margin-top:8px;font-size:20px;font-weight:550}.stat button{max-width:100%;overflow-wrap:anywhere}
  svg{display:block;width:100%;max-height:460px;aspect-ratio:1;background:var(--secondary-background-color,#111d29);border-radius:12px;touch-action:none;user-select:none}svg polygon{vector-effect:non-scaling-stroke}svg circle.vertex{cursor:grab;fill:var(--primary-color,#63d8ba);stroke:#fff;stroke-width:1;vector-effect:non-scaling-stroke}.vertices{max-height:200px;overflow:auto;margin-top:12px}.vertex-row{display:flex;align-items:center;gap:8px;padding:6px 0}.vertex-row label{flex:1}.vertex-row input{width:100%}.vertex-row span{width:20px}.empty{text-align:center;padding:28px 10px;line-height:1.7}.legend{display:flex;justify-content:space-between;margin-top:8px;font-size:11px;color:var(--secondary-text-color,#9aaabd)}
  .write-target{display:flex;align-items:center;gap:10px;padding:12px 0}.write-target code{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:11px ui-monospace,monospace}.write-target button{flex-shrink:0;font-size:12px}.write-target>.muted{max-width:110px}
  .radar-layout{display:grid;grid-template-columns:minmax(0,1fr) 160px;gap:14px;align-items:start}.radar-plot{min-width:0}.presence-panel{padding:12px;background:var(--secondary-background-color,#202d3b);border-radius:12px}.presence-panel h3{font-size:13px;margin:0 0 12px}.signal{display:flex;flex-direction:column;align-items:start;gap:6px;padding:9px 0;border-bottom:1px solid var(--divider-color,#2a3746)}.signal:last-child{border-bottom:0}.signal button{font-size:12px;overflow-wrap:anywhere}.signal-state{font-size:11px;display:flex;gap:6px;align-items:center}.signal-state:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}.signal-state.detected{color:var(--primary-color,#63d8ba)}.signal-state.clear{color:var(--secondary-text-color,#9aaabd)}.signal-state.unknown{color:#e7a85a}
  @media(max-width:600px){.radar-layout{grid-template-columns:1fr}.signal-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:0 12px}}
  @media(max-width:420px){header{padding:18px 16px 12px}.body{padding:16px}.control{max-width:56%}.row{gap:8px}.control input[type=number]{width:80px}.vertex-row{gap:4px}}
`
);

// src/editor.ts
var fields = [
  ["title", "Title"],
  ["entity_prefix", "Entity prefix (without the domain)"],
  ["entities", "Additional entity IDs (one per line)"]
];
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
  setConfig(config) {
    this.config = structuredClone(config);
    this.render();
  }
  render() {
    const c = this.config;
    this.root.innerHTML = `<style>${styles}label{display:block;margin:16px 0}label input{display:block;width:100%;margin-top:6px}textarea{margin-top:6px}p{line-height:1.6}</style><p>Choose an entity prefix, or paste the entity IDs you want to expose. Enable disabled configuration entities on the Home Assistant device page first.</p>${fields.map(
      ([key, label]) => `<label>${label}${key === "entities" ? `<textarea rows="3" data-key="entities">${esc((c.entities ?? []).join("\n"))}</textarea>` : `<input data-key="${key}" value="${esc(c[key] ?? "")}">`}</label>`
    ).join(
      ""
    )}<label>Zones (JSON)<textarea aria-label="Zones JSON" rows="8" data-key="zones">${esc(JSON.stringify(c.zones ?? [{ name: "Zone 1", points: [] }], null, 2))}</textarea><small>Each zone: name, type (detection/exclusion), optional text/input_text entity, format (native/json), points: [[x,y],…], Map points use metres. Native Lite/Pro entities are discovered by prefix and use x:y;x:y in mm, up to 20 vertices. Set format:"native" for renamed native entities; custom JSON entities use format:"json". Empty device slots are assigned automatically. Exclusions map to firmware exclusion slots.</small></label>
      <label>Map bounds (metres, JSON)<textarea rows="5" data-key="bounds">${esc(JSON.stringify(c.bounds ?? { x_min: -8, x_max: 8, y_min: 0, y_max: 8 }, null, 2))}</textarea></label>
      <label>Radar coverage (schematic, JSON)<textarea rows="5" data-key="radar">${esc(JSON.stringify(c.radar ?? { x: 0, y: 0, heading: 0, fov: "auto", range: 8 }, null, 2))}</textarea><small>fov:"auto" uses nominal 120° for Lite/Pro tracking; a number sets a manual full angle. heading 0 points up (+Y), 90 right (+X). Cone range follows Max Distance automatically (m/cm/mm); range is the manual fallback. Set range_entity to override discovery, e.g. "number.living_room_max_distance". On Pro use its tracking range for the tracking cone. The cone follows the firmware installation-angle entity; set angle_entity for a renamed ID or follow_installation_angle:false to opt out. heading adds an offset. Reported dots are not rotated again.</small></label>
      <label>Live targets (JSON)<textarea rows="4" data-key="targets">${esc(JSON.stringify(c.targets ?? null, null, 2))}</textarea><small>X/Y dots: [{"x":"sensor.target_x","y":"sensor.target_y","active":"binary_sensor.target_present","scale":0.001}]. Distance arcs: [{"distance":"sensor.target_distance","active":"binary_sensor.mmwave","scale":1}]. Use null or omit targets for automatic Lite/Pro X/Y discovery (or EP1 distance arcs); [] disables it. Per-target active reporting is required for discovered dots. Scale 1 = metres, 0.001 = mm.</small></label>
      <label>Presence signals (JSON; omit for automatic discovery)<textarea rows="4" data-key="presence_entities">${esc(JSON.stringify(c.presence_entities ?? null, null, 2))}</textarea><small>Use null for automatic discovery, [] to hide signals, or [{"entity":"binary_sensor.room_occupancy","name":"Overall occupancy"}].</small></label><p class="error" role="alert"></p>`;
  }
};

// src/everything-presence-card.ts
var presenceLabels = {
  on: "Detected",
  off: "Clear",
  unknown: "Unknown",
  unavailable: "Unavailable"
};
var EverythingPresenceCard = class extends HTMLElement {
  root = this.attachShadow({ mode: "open" });
  _drafts = /* @__PURE__ */ new Map();
  _dirty = /* @__PURE__ */ new Set();
  _sources = /* @__PURE__ */ new Map();
  _writes = /* @__PURE__ */ new Map();
  _config = normalizeConfig({});
  _entities = discover(this._config, {});
  _hass;
  _signature = "";
  _zone = 0;
  _pending = false;
  _draw = false;
  _drag;
  _pointer;
  _export = "";
  _message = "";
  _error = false;
  _loadError = "";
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
  static getStubConfig() {
    return {
      title: "Everything Presence",
      entity_prefix: "everything_presence_one",
      zones: [{ name: "Zone 1", points: [] }]
    };
  }
  setConfig(config) {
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
  set hass(hass) {
    const previous = this._hass;
    this._hass = hass;
    this._refreshEntities();
    if (this._drag !== void 0 || this.root.activeElement?.matches("input,select,textarea") || this._pending)
      return;
    const { ids, targets } = this._entities;
    const signature = ids.join("|") + JSON.stringify(
      targets.map((t) => [t.x, t.y, t.distance, t.active].map((id) => this._state(id)))
    );
    if (signature !== this._signature || ids.some((id) => previous?.states[id] !== hass.states[id])) {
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
  _state(id) {
    return id ? this._hass?.states[id] : void 0;
  }
  _refreshEntities() {
    this._entities = discover(this._config, this._hass?.states ?? {});
    if (!this._hass) return;
    const { slots } = this._entities;
    const claimed = new Set(this._config.zones.map((z) => z.entity));
    for (const [i, z] of this._config.zones.entries()) {
      if (z.entity || z.format === "json") continue;
      const slot = slots.find((s) => {
        const state = this._state(s.entity);
        return s.type === z.type && !claimed.has(s.entity) && state && polygonAvailable(s, state) && ["", "unknown"].includes(state.state.trim());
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
  _polygonIndicator(zone) {
    return `<div class="write-target" data-write-target><span class="muted">Device polygon entity</span><code title="${esc(zone.entity ?? "Not mapped")}">${esc(zone.entity ?? "Not mapped")}</code>${zone.entity ? `<button data-more="${esc(zone.entity)}">Entity details</button>` : ""}</div>`;
  }
  _writeProblem(zone, points) {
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
        initializeText: polygonFormat(zone) === "native"
      });
    } catch (e) {
      return errorMessage(e);
    }
    const mode = polygonFormat(zone) === "native" ? this._entities.mode : void 0;
    if (mode && this._state(mode)?.state !== "on")
      return "Enable polygon mode before writing. This switches the device from rectangular to polygon zones.";
    if (this._writes.has(this._zone))
      return "Waiting for Home Assistant to report the written polygon. Reload to read the current state.";
    if (!this._dirty.has(this._zone)) return "Draw or edit the polygon to enable writing.";
    return this._pending ? "A request is in progress." : "";
  }
  _presencePanel() {
    const signals = this._entities.signals;
    return `<aside class="presence-panel" aria-label="Presence detection signals"><h3>Presence signals</h3><div class="signal-list" aria-live="polite">${signals.length ? signals.map((signal) => {
      const state = this._state(signal.entity);
      const status = !state ? "Not found" : presenceLabels[state.state] ?? "Unknown";
      return `<div class="signal" data-presence="${esc(signal.entity)}"><button class="link" data-more="${esc(signal.entity)}">${esc(signal.name ?? state?.attributes.friendly_name ?? signal.entity)}</button><span class="signal-state ${state?.state === "on" ? "detected" : state?.state === "off" ? "clear" : "unknown"}">${status}</span></div>`;
    }).join("") : '<p class="muted">No presence signals found. Set an entity prefix or presence_entities.</p>'}</div></aside>`;
  }
  _coverageRadar() {
    const configured = this._config.radar, id = this._entities.range, state = this._state(id);
    const tracking = this._entities.targets.some((t) => t.x && t.y) || this._entities.slots.length > 0;
    const angleId = this._entities.angle, angleState = this._state(angleId);
    const validAngle = angleState && available(angleState) && angleState.state.trim() !== "" && Number.isFinite(Number(angleState.state)) && ["°", "º", "deg", "degrees"].includes(angleState.attributes.unit_of_measurement ?? "");
    const radar = {
      ...configured,
      fov: configured.fov === "auto" ? tracking ? 120 : 90 : configured.fov,
      heading: configured.heading + (validAngle ? Number(angleState.state) : 0),
      angleNote: configured.fov === "auto" ? tracking ? "Nominal LD2450 horizontal field of view: 120°." : "Sensor type unknown; using schematic 90° field of view." : `Manual field of view: ${configured.fov}°.`,
      headingNote: validAngle ? `Cone follows ${angleId} (${angleState.state}°); reported coordinates are already rotated by the firmware.` : angleId ? `Installation angle unavailable or has unsupported units; using manual heading ${configured.heading}°.` : ""
    };
    const scale = unitScale(state);
    const range = scale ? Number(state?.state) * scale : NaN;
    if (state && available(state) && state.state.trim() !== "" && Number.isFinite(range) && range >= 0) {
      return {
        ...radar,
        range,
        rangeNote: `Range follows ${id} (${state.state} ${state.attributes.unit_of_measurement}).`
      };
    }
    return {
      ...radar,
      rangeNote: id ? `Cannot read a valid Max Distance in m, cm or mm from ${id}; showing manual fallback ${radar.range} m.` : `No Max Distance entity found; showing manual range ${radar.range} m.`
    };
  }
  _points() {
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
        this._loadError = polygonFormat(zone) === "json" ? "The polygon entity is not a JSON array of [x, y] vertices. Check its firmware format before writing." : "The polygon entity is not a native x:y;x:y string in millimetres.";
      }
    }
    this._sources.set(this._zone, state?.state);
    const copy = structuredClone(points);
    this._drafts.set(this._zone, copy);
    return copy;
  }
  _edit(points) {
    this._drafts.set(this._zone, points);
    this._dirty.add(this._zone);
    this._message = "";
  }
  _render() {
    const { ids } = this._entities;
    for (const [i, zone] of this._config.zones.entries()) {
      const reported = this._state(zone.entity)?.state;
      const pending = this._writes.get(i);
      if (pending !== void 0 && reported === pending) {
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
  _zones() {
    this._loadError = "";
    const zone = this._config.zones[this._zone], p = this._points(), b = this._config.bounds, radar = this._coverageRadar();
    const projection = mapProjection(b), { sx, sy, height, viewHeight } = projection;
    const error = validatePolygon(p, b, polygonLimit(zone)), state = this._state(zone?.entity);
    if (state && polygonAvailable(zone, state)) {
      try {
        reportedPolygon(zone, state);
      } catch {
        this._loadError = polygonFormat(zone) === "json" ? "The polygon entity is not a JSON array of [x, y] vertices. Check its firmware format before writing." : "The polygon entity is not a native x:y;x:y string in millimetres.";
      }
    }
    const conflict = this._dirty.has(this._zone) && state?.state !== this._sources.get(this._zone);
    const writeProblem = zone ? this._writeProblem(zone, p) : "", writable = zone && !writeProblem;
    const quietProblem = writeProblem.startsWith("Draw or edit") || writeProblem.startsWith("Waiting for") || writeProblem === "A request is in progress." || writeProblem === error && !this._dirty.has(this._zone) && p.length === 0;
    const visibleError = this._loadError || (conflict ? writeProblem : "") || (!quietProblem ? writeProblem : "");
    const vertices = p.map(([x, y]) => `${sx(x)},${sy(y)}`).join(" ");
    const otherZones = this._config.zones.map((z, i) => {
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
      const color2 = z.type === "exclusion" ? "#fa8e94" : "#63d8ba";
      return `<polygon data-zone-overlay="${i}" points="${points.map(([x, y]) => `${sx(x)},${sy(y)}`).join(" ")}" fill="${color2}15" stroke="${color2}" stroke-width="1.5" ${z.type === "exclusion" ? 'stroke-dasharray="6 4"' : ""}><title>${esc(z.name)} · ${z.type}${z.entity ? "" : " · draft"}</title></polygon>`;
    }).join("");
    const labels = [];
    const targets = this._entities.targets.map((t, i) => {
      const name = t.name ?? `Target ${i + 1}`, active = !t.active || this._state(t.active)?.state === "on";
      if (!active) {
        const signal = this._state(t.active)?.state;
        labels.push(
          `${name}: ${signal === "off" ? "clear" : signal ? `active signal ${signal}` : "active entity missing; enable target-active reporting or configure its entity"}`
        );
        return "";
      }
      if (t.coordinateError) {
        labels.push(`${name}: ${t.coordinateError}`);
        return "";
      }
      const numeric = (id, scale = t.scale ?? 1) => {
        const s = this._state(id);
        return s && available(s) && s.state.trim() !== "" && Number.isFinite(Number(s.state)) ? Number(s.state) * scale : null;
      };
      if (t.distance !== void 0) {
        const distance = numeric(t.distance);
        if (distance === null || distance < 0) {
          labels.push(`${name}: distance unavailable`);
          return "";
        }
        labels.push(`${name}: ${Number(distance.toFixed(3))} m · bearing unknown`);
        return distance > 0 ? `<path data-range-target="${i}" d="${radarArc(radar, distance, projection)}" fill="none" stroke="#f6bb63" stroke-width="4" stroke-dasharray="8 4"><title>${esc(labels.at(-1))}</title></path>` : "";
      }
      const x = numeric(t.x, t.xScale ?? t.scale ?? 1), y = numeric(t.y, t.yScale ?? t.scale ?? 1);
      if (x === null || y === null) {
        labels.push(`${name}: coordinates unavailable`);
        return "";
      }
      const outside = x < b.x_min || x > b.x_max || y < b.y_min || y > b.y_max;
      const coverage = targetCoverage(x, y, radar);
      labels.push(
        `${name}: X ${Number(x.toFixed(3))}, Y ${Number(y.toFixed(3))} m${outside ? " · outside map" : ""}${coverage.outsideAngle ? " · outside nominal cone angle" : ""}${coverage.outsideRange ? " · beyond drawn range" : ""}`
      );
      if (outside) return "";
      const targetColor = ["#f6bb63", "#79bcff", "#d4a0ff"][((t.slot ?? i + 1) - 1) % 3];
      return `<g data-xy-target="${i}" data-target-name="${esc(name)}"><circle cx="${sx(x)}" cy="${sy(y)}" r="7" fill="${targetColor}" stroke="#fff" stroke-width="1"><title>${esc(labels.at(-1))}</title></circle><text x="${sx(x) + 11}" y="${sy(y) - 8}" fill="${targetColor}" font-size="11">${esc(name)}</text></g>`;
    }).join("");
    const cone = radarArc(radar, radar.range, projection);
    const rings = radar.range > 0 ? [0.25, 0.5, 0.75].map(
      (fraction) => `<path d="${radarArc(radar, radar.range * fraction, projection)}" fill="none" stroke="#63d8ba" stroke-opacity=".18"/>`
    ).join("") : "";
    const color = zone?.type === "exclusion" ? "#fa8e94" : error ? "#e7a85a" : "#63d8ba";
    const mode = polygonFormat(zone) === "native" ? this._entities.mode : void 0;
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
      ${zone ? `${this._polygonIndicator(zone)}<div class="legend"><span>X ${b.x_min} to ${b.x_max} m · Y ${b.y_min} to ${b.y_max} m</span><span>${p.length}/${polygonLimit(zone)} vertices</span></div>
      <div class="vertices">${p.map(([x, y], i) => `<div class="vertex-row"><span>${i + 1}</span><label><small>X (m)</small><input type="number" step="0.01" aria-label="Vertex ${i + 1} X" data-coordinate="${i},0" value="${x}"></label><label><small>Y (m)</small><input type="number" step="0.01" aria-label="Vertex ${i + 1} Y" data-coordinate="${i},1" value="${y}"></label><button data-remove="${i}" aria-label="Remove vertex ${i + 1}">×</button></div>`).join("")}</div>
      <div class="toolbar"><button data-action="export" ${error ? "disabled" : ""}>Export points & zone</button><button class="primary" data-action="save" ${!writable ? "disabled" : ""}>${this._pending ? "Writing…" : "Write polygon"}</button></div>
      ${visibleError ? `<p class="error" role="alert" data-write-reason>${esc(visibleError)}</p>` : ""}
      ${this._export ? `<label><small>Points (metres)</small><textarea readonly rows="4">${esc(this._export)}</textarea></label><label><small>Zone configuration (copy into the editor's zones array; includes its type)</small><textarea readonly rows="5">${esc(JSON.stringify({ ...zone, points: p }, null, 2))}</textarea></label>` : ""}` : '<p class="muted">No polygon slots found. Check the device prefix and enable its polygon entities.</p>'}`;
  }
  _more(id) {
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId: id }
      })
    );
  }
  async _call(id) {
    if (!this._hass) return;
    try {
      const args = settingService(id, void 0, this._state(id));
      this._pending = true;
      this._message = "Sending…";
      this._error = false;
      this._render();
      await this._hass.callService(...args);
      this._message = "Request accepted by Home Assistant. Check the reported state for confirmation.";
    } catch (e) {
      this._message = errorMessage(e);
      this._error = true;
    } finally {
      this._pending = false;
      this._render();
    }
  }
  async _save() {
    if (!this._hass) return;
    const zone = this._config.zones[this._zone], points = this._points(), index = this._zone;
    try {
      const error = validatePolygon(points, this._config.bounds, polygonLimit(zone));
      if (error) throw new Error(error);
      if (!zone?.entity)
        throw new Error("No polygon entity configured. Export this draft instead.");
      if (this._writes.has(index))
        throw new Error(
          "Waiting for the previous polygon write to be reported. Reload before retrying."
        );
      if (this._state(zone.entity)?.state !== this._sources.get(index))
        throw new Error("Device polygon changed. Export or reload before writing.");
      const state = this._state(zone.entity);
      if (!state || !polygonAvailable(zone, state))
        throw new Error(this._writeProblem(zone, points));
      reportedPolygon(zone, state);
      const mode = polygonFormat(zone) === "native" ? this._entities.mode : void 0;
      if (mode && this._state(mode)?.state !== "on")
        throw new Error("Enable polygon mode before writing.");
      const value = encodePolygon(points, polygonFormat(zone));
      const args = settingService(zone.entity, value, state, {
        initializeText: polygonFormat(zone) === "native"
      });
      this._writes.set(index, value);
      this._pending = true;
      this._error = false;
      this._message = "Writing polygon…";
      this._render();
      await this._hass.callService(...args);
      this._message = "Write accepted by Home Assistant. Reload to read the reported polygon and verify the device applied it.";
    } catch (e) {
      this._writes.delete(index);
      this._message = errorMessage(e);
      this._error = true;
    } finally {
      this._pending = false;
      this._render();
    }
  }
  _click(e) {
    if (!(e.target instanceof Element)) return;
    const el = e.target.closest("button");
    if (!el || el.disabled || this._pending) return;
    const d = el.dataset;
    if (d.more) {
      this._more(d.more);
      return;
    }
    if (d.remove !== void 0) {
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
      if (this._dirty.has(this._zone) && !window.confirm("Discard this draft and reload the reported polygon?"))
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
  _change({ target }) {
    if (this._pending) return;
    if (target instanceof HTMLSelectElement && target.dataset.zone !== void 0) {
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
      const vertex = index === void 0 ? void 0 : points[index];
      if (vertex && (axis === 0 || axis === 1) && target.value.trim() && Number.isFinite(value)) {
        vertex[axis] = value;
        this._edit(points);
        this._export = "";
      }
      this._render();
    }
  }
  _mapPoint(e) {
    const svg = this.root.querySelector("svg"), matrix = svg?.getScreenCTM();
    if (!matrix) return null;
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()), b = this._config.bounds;
    const { scale } = mapProjection(b);
    return [
      Number(Math.max(b.x_min, Math.min(b.x_max, b.x_min + (point.x - 24) / scale)).toFixed(2)),
      Number(Math.max(b.y_min, Math.min(b.y_max, b.y_max - (point.y - 24) / scale)).toFixed(2))
    ];
  }
  _pointerDown(e) {
    if (this._pending || !this._config.zones[this._zone] || e.button !== 0 || !(e.target instanceof SVGElement))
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
    } else if (e.target.dataset.vertex !== void 0) {
      this._drag = Number(e.target.dataset.vertex);
      this._pointer = e.pointerId;
      svg.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
  }
  _pointerMove(e) {
    if (this._drag === void 0 || e.pointerId !== this._pointer) return;
    const point = this._mapPoint(e);
    if (!point) return;
    const p = structuredClone(this._points());
    p[this._drag] = point;
    this._edit(p);
    this._export = "";
    const { sx, sy } = mapProjection(this._config.bounds);
    const circle = this.root.querySelector(`[data-vertex="${this._drag}"]`);
    circle?.setAttribute("cx", String(sx(point[0])));
    circle?.setAttribute("cy", String(sy(point[1])));
    this.root.querySelector("[data-selected-zone]")?.setAttribute("points", p.map(([x, y]) => `${sx(x)},${sy(y)}`).join(" "));
  }
  _pointerEnd() {
    if (this._drag !== void 0) {
      this._drag = void 0;
      this._pointer = void 0;
      this._render();
    }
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

import { isPoint, nativePolygonSlot, polygonLimit, validatePolygon } from "./geometry.ts";
import type { Bounds, CardConfig, NormalizedConfig, RadarConfig, ZoneConfig } from "./types.ts";

export const defaultBounds: Bounds = { x_min: -8, x_max: 8, y_min: 0, y_max: 8 };
export const defaultCoverage = { x: 0, y: 0, heading: 0, fov: "auto", range: 8 } as const;
const defaultRadar: RadarConfig = { ...defaultCoverage, follow_installation_angle: true };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isList(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function optionalString(value: unknown): boolean {
  return value === undefined || typeof value === "string";
}

function validateBounds(value: unknown): asserts value is Partial<Bounds> {
  if (!isRecord(value)) throw new Error("bounds must be an object.");
  const b = { ...defaultBounds, ...value };
  if (!Object.values(b).every(Number.isFinite) || b.x_min >= b.x_max || b.y_min >= b.y_max)
    throw new Error("Map bounds must be finite, increasing numbers.");
}

function validateRadar(value: unknown) {
  if (!isRecord(value)) throw new Error("radar must be an object.");
  const radar = { ...defaultRadar, ...value };
  if (
    ![radar.x, radar.y, radar.heading, radar.range].every(Number.isFinite) ||
    (radar.fov !== "auto" && (!Number.isFinite(radar.fov) || radar.fov <= 0 || radar.fov >= 360)) ||
    radar.range <= 0
  )
    throw new Error(
      "Radar position/heading must be finite; fov must be auto or between 0 and 360 degrees and range must be positive.",
    );
  if (typeof radar.follow_installation_angle !== "boolean")
    throw new Error("radar.follow_installation_angle must be true or false.");
  for (const key of ["angle_entity", "range_entity"]) {
    const id = value[key];
    if (
      id !== undefined &&
      (typeof id !== "string" || !/^(number|input_number|sensor)\.[a-z0-9_]+$/.test(id))
    )
      throw new Error(`radar.${key} must be a number, input_number, or sensor entity ID.`);
  }
}

function validateZone(zone: unknown): asserts zone is ZoneConfig {
  if (!isRecord(zone) || typeof zone.name !== "string" || !zone.name.trim())
    throw new Error("Each zone needs a name.");
  if (zone.type !== undefined && zone.type !== "detection" && zone.type !== "exclusion")
    throw new Error("Zone type must be detection or exclusion.");
  if (
    zone.entity !== undefined &&
    (typeof zone.entity !== "string" || !/^(text|input_text)\.[a-z0-9_]+$/.test(zone.entity))
  )
    throw new Error("Polygon entity must use the text or input_text domain.");
  if (zone.format !== undefined && zone.format !== "json" && zone.format !== "native")
    throw new Error("Polygon format must be json or native.");
  const slot = nativePolygonSlot(zone.entity);
  if (slot && zone.type && slot.type !== zone.type)
    throw new Error("Zone type must match its native detection/exclusion entity.");
  if (slot && zone.format === "json")
    throw new Error("Native firmware polygon entities require format: native.");
  const limit = zone.max_vertices;
  if (
    limit !== undefined &&
    (typeof limit !== "number" || !Number.isInteger(limit) || limit < 3 || limit > 256)
  )
    throw new Error("max_vertices must be an integer from 3 to 256.");
  if (zone.points !== undefined) {
    if (!isList(zone.points)) throw new Error("Zone points must be an array.");
    if (!zone.points.every(isPoint))
      throw new Error(`${zone.name}: Each vertex must contain two finite numbers.`);
  }
}

function validTarget(target: unknown): boolean {
  if (!isRecord(target) || !optionalString(target.name) || !optionalString(target.active))
    return false;
  const { x, y, distance, scale } = target;
  return (
    (scale === undefined || scale === 1 || scale === 0.01 || scale === 0.001) &&
    ((typeof x === "string" && typeof y === "string" && distance === undefined) ||
      (typeof distance === "string" && x === undefined && y === undefined))
  );
}

function validSignal(signal: unknown): boolean {
  const id = isRecord(signal) && optionalString(signal.name) ? signal.entity : signal;
  return typeof id === "string" && /^(binary_sensor|input_boolean)\.[a-z0-9_]+$/.test(id);
}

// Both dashboard YAML and the editor's JSON fields arrive from outside TypeScript.
export function validateConfig(config: unknown): asserts config is CardConfig {
  if (!isRecord(config)) throw new Error("Card configuration must be an object.");
  if (!optionalString(config.type) || !optionalString(config.title))
    throw new Error("Card type and title must be strings.");
  const { entity_prefix, polygon_mode_entity, entities, targets, presence_entities } = config;
  if (
    entity_prefix !== undefined &&
    (typeof entity_prefix !== "string" || !/^[a-z0-9_]*$/.test(entity_prefix))
  )
    throw new Error("entity_prefix must contain only lowercase letters, digits, and underscores.");
  if (
    polygon_mode_entity !== undefined &&
    (typeof polygon_mode_entity !== "string" || !/^switch\.[a-z0-9_]+$/.test(polygon_mode_entity))
  )
    throw new Error("polygon_mode_entity must be a switch entity ID.");
  if (
    entities !== undefined &&
    (!isList(entities) || !entities.every((id) => typeof id === "string" && id.includes(".")))
  )
    throw new Error("entities must be a list of entity IDs.");
  if (config.radar !== undefined) validateRadar(config.radar);
  if (config.bounds !== undefined) validateBounds(config.bounds);
  const bounds = { ...defaultBounds, ...config.bounds };
  if (config.zones !== undefined) {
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
  if (
    presence_entities != null &&
    (!isList(presence_entities) || !presence_entities.every(validSignal))
  )
    throw new Error(
      "presence_entities must list binary_sensor/input_boolean IDs or objects with an entity ID and optional name.",
    );
}

export function normalizeConfig(config: unknown): NormalizedConfig {
  validateConfig(config);
  return {
    title: "Everything Presence",
    ...config,
    radar: { ...defaultRadar, ...config.radar },
    bounds: { ...defaultBounds, ...config.bounds },
    zones: structuredClone(config.zones ?? []).map((zone) => ({
      ...zone,
      type: zone.type ?? nativePolygonSlot(zone.entity)?.type ?? "detection",
    })),
  };
}

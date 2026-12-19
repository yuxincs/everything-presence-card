import { nativePolygonSlot, polygonFormat } from "./geometry.ts";
import { unitScale } from "./home-assistant.ts";
import type {
  HomeAssistant,
  NormalizedConfig,
  PresenceSignal,
  Scale,
  TargetConfig,
  ZoneType,
} from "./types.ts";

type States = HomeAssistant["states"];
type Target = TargetConfig & {
  slot?: number;
  xScale?: Scale;
  yScale?: Scale;
  coordinateError?: string;
};

interface NativeSlot {
  entity: string;
  type: ZoneType;
  slot: number;
  format: "native";
  name: string;
}

function nativeSlots(config: NormalizedConfig, states: States): NativeSlot[] {
  const prefix = config.entity_prefix;
  const configured = config.zones.flatMap((z) =>
    z.entity && polygonFormat(z) === "native" ? [z.entity] : [],
  );
  const ids = new Set([
    ...configured,
    ...Object.keys(states).filter(
      (id) => prefix && id.startsWith(`text.${prefix}_`) && nativePolygonSlot(id),
    ),
  ]);
  return [...ids]
    .map((entity): NativeSlot => {
      const configuredZone = config.zones.find((z) => z.entity === entity);
      const slot = nativePolygonSlot(entity);
      return {
        entity,
        type: slot?.type ?? configuredZone?.type ?? "detection",
        slot: slot?.slot ?? 99,
        format: "native",
        name: `${slot?.type === "exclusion" || configuredZone?.type === "exclusion" ? "Exclusion" : "Zone"} ${slot?.slot ?? "custom"}`,
      };
    })
    .sort(
      (a, b) => a.type.localeCompare(b.type) || a.slot - b.slot || a.entity.localeCompare(b.entity),
    );
}

function targetsFor(config: NormalizedConfig, states: States): Target[] {
  // Explicit targets (including []) take precedence over discovery.
  if (config.targets) return config.targets;
  const prefix = config.entity_prefix;
  if (!prefix) return [];
  const targets = [1, 2, 3].flatMap((slot): Target[] => {
    const stems = [
      `target_${slot}`,
      `target${slot}`,
      `ld2450_target_${slot}`,
      `tracking_target_${slot}`,
    ];
    const stem = stems.find(
      (s) => states[`sensor.${prefix}_${s}_x`] || states[`sensor.${prefix}_${s}_y`],
    );
    const active = stems
      .flatMap((s) => [
        `binary_sensor.${prefix}_${s}_active`,
        `binary_sensor.${prefix}_${s}_presence`,
        `binary_sensor.${prefix}_${s}_present`,
      ])
      .find((id) => states[id]);
    if (!stem && !active) return [];
    const base = stem ?? `target_${slot}`;
    const x = `sensor.${prefix}_${base}_x`,
      y = `sensor.${prefix}_${base}_y`;
    const target: Target = {
      name: `Target ${slot}`,
      slot,
      x,
      y,
      active: active ?? `binary_sensor.${prefix}_${base}_active`,
    };
    const xScale = unitScale(states[x]),
      yScale = unitScale(states[y]);
    if (!states[x] || !states[y]) {
      target.coordinateError =
        "X/Y entities missing; enable target position reporting or configure targets manually";
    } else if (!xScale || !yScale) {
      target.coordinateError =
        "X/Y units must be m, cm or mm; configure targets with an explicit scale for other metadata";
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
    { name: "EP1 target distance", distance, active: `binary_sensor.${prefix}_mmwave`, scale },
  ];
}

function presenceSignals(
  config: NormalizedConfig,
  states: States,
  targets: Target[],
): PresenceSignal[] {
  if (config.presence_entities)
    return config.presence_entities.map((s) => (typeof s === "string" ? { entity: s } : s));
  const signals: PresenceSignal[] = [],
    prefix = config.entity_prefix;
  const groups: [string, string[]][] = [
    ["Overall occupancy", ["occupancy"]],
    ["mmWave presence", ["mmwave_presence", "mmwave"]],
    ["Static presence", ["static_presence"]],
    ["Tracking presence", ["tracking_presence", "target_presence"]],
    ["PIR motion", ["motion", "pir"]],
    ...[1, 2, 3].map((i): [string, string[]] => [
      `Target ${i}`,
      [`target_${i}_active`, `target_${i}_presence`, `target_${i}_present`, `target${i}_active`],
    ]),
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

export function discover(config: NormalizedConfig, states: States) {
  const prefix = config.entity_prefix;
  function find(domain: string, suffixes: string[]) {
    if (!prefix) return undefined;
    return suffixes.map((s) => `${domain}.${prefix}_${s}`).find((id) => states[id]);
  }

  const slots = nativeSlots(config, states);
  const targets = targetsFor(config, states);
  const signals = presenceSignals(config, states, targets);
  const mode =
    config.polygon_mode_entity ??
    find("switch", [
      "polygon_zones",
      "polygon_mode",
      "ld2450_polygon_zones",
      "ld2450_polygon_mode",
    ]);
  // Prefer tracking range on dual-radar devices; never discover a static-specific range.
  const range =
    config.radar.range_entity ??
    find("number", [
      "tracking_detection_range",
      "tracking_max_distance",
      "ld2450_max_distance",
      "max_distance",
      "mmwave_max_distance",
      "mmwave_maximum_distance",
      "mmwave_distance_max",
      "mmwave_distance",
    ]);
  const angle = config.radar.follow_installation_angle
    ? (config.radar.angle_entity ??
      find("number", [
        "tracking_sensor_angle",
        "ld2450_installation_angle",
        "tracking_installation_angle",
        "installation_angle",
      ]))
    : undefined;
  const watched = [
    ...(config.entities ?? []),
    ...Object.keys(states).filter((id) => prefix && id.split(".")[1]?.startsWith(`${prefix}_`)),
    ...config.zones.map((z) => z.entity),
    range,
    angle,
    mode,
    ...signals.map((s) => s.entity),
  ];
  const ids = [...new Set(watched.filter((id) => id !== undefined))].sort();
  return { slots, targets, signals, mode, range, angle, ids };
}

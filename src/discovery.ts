import { nativePolygonSlot, polygonEntityPattern } from "./geometry.ts";
import type { States, Zone } from "./types.ts";

export type Entities = ReturnType<typeof discover>;

const sources = [
  /^binary_sensor\.([a-z0-9_]+)_(?:mmwave(?:_presence)?|static_presence|tracking_presence|target_presence)$/,
  /^binary_sensor\.([a-z0-9_]+?)_(?:(?:ld2450|tracking)_target_|target_?)[1-3]_(?:active|presence|present)$/,
  /^sensor\.([a-z0-9_]+)_mmwave_target_distance$/,
  /^sensor\.([a-z0-9_]+?)_(?:(?:ld2450|tracking)_target_|target_?)[1-3]_[xy]$/,
  polygonEntityPattern,
  /^binary_sensor\.(everything_presence_(?:one|lite|pro)(?:_[a-z0-9_]+)?)_occupancy$/,
];

export function entityPrefixes(states: States) {
  const prefixes = new Set<string>();
  for (const id of Object.keys(states)) {
    for (const pattern of sources) {
      const prefix = pattern.exec(id)?.[1];
      if (!prefix) continue;
      prefixes.add(prefix);
      break;
    }
  }
  return [...prefixes].sort();
}

interface Signal {
  name: string;
  entity: string;
}

type Target = { name: string; active: string } & (
  { slot: number; x: string; y: string } | { distance: string }
);

function targetsFor(prefix: string, states: States): Target[] {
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
      .flatMap((s) =>
        ["active", "presence", "present"].map((suffix) => `binary_sensor.${prefix}_${s}_${suffix}`),
      )
      .find((id) => states[id]);
    if (!stem && !active) return [];
    const base = stem ?? `target_${slot}`;
    return [
      {
        name: `Target ${slot}`,
        slot,
        x: `sensor.${prefix}_${base}_x`,
        y: `sensor.${prefix}_${base}_y`,
        active: active ?? `binary_sensor.${prefix}_${base}_active`,
      },
    ];
  });
  if (targets.length) return targets;
  const distance = `sensor.${prefix}_mmwave_target_distance`;
  if (!states[distance]) return [];
  const active = `binary_sensor.${prefix}_mmwave`;
  return [
    {
      name: "EP1 target distance",
      distance,
      active: states[active] ? active : active + "_presence",
    },
  ];
}

const signalGroups: [string, string[]][] = [
  ["Overall occupancy", ["occupancy"]],
  ["mmWave presence", ["mmwave_presence", "mmwave"]],
  ["Static presence", ["static_presence"]],
  ["Tracking presence", ["tracking_presence", "target_presence"]],
  ["PIR motion", ["motion", "pir"]],
];

export function discover(prefix: string, states: States) {
  function find(domain: string, suffixes: string[]) {
    if (!prefix) return undefined;
    return suffixes.map((s) => `${domain}.${prefix}_${s}`).find((id) => states[id]);
  }

  const ids = prefix
    ? Object.keys(states).filter((id) => id.startsWith(prefix + "_", id.indexOf(".") + 1))
    : [];
  const slots = ids
    .flatMap((entity): Zone[] => {
      const slot = nativePolygonSlot(entity, prefix);
      if (!slot) return [];
      const fallback = `${slot.type === "exclusion" ? "Exclusion" : "Zone"} ${slot.slot}`;
      const label = states[entity]?.attributes.friendly_name?.trim();
      // The generated friendly name often starts with a long device name.
      const name =
        !label || /\b(?:zone|exclusion)\s*\d+(?:\s+polygon)?$/i.test(label) ? fallback : label;
      return [{ entity, name, type: slot.type, slot: slot.slot }];
    })
    .sort(
      (a, b) => a.type.localeCompare(b.type) || a.slot - b.slot || a.entity.localeCompare(b.entity),
    );

  const targets = targetsFor(prefix, states);
  const signals: Signal[] = [];
  for (const [name, suffixes] of signalGroups) {
    const entity = find("binary_sensor", suffixes);
    if (entity) signals.push({ name, entity });
  }
  for (const { active, name } of targets) {
    if (!signals.some((s) => s.entity === active)) signals.push({ name, entity: active });
  }
  const mode = find("switch", [
    "polygon_zones",
    "polygon_mode",
    "ld2450_polygon_zones",
    "ld2450_polygon_mode",
    "tracking_polygon_zones",
    "tracking_polygon_mode",
  ]);
  // Prefer tracking range on dual-radar devices.
  const range = find("number", [
    "tracking_detection_range",
    "tracking_max_distance",
    "ld2450_max_distance",
    "max_distance",
    "mmwave_max_distance",
    "mmwave_maximum_distance",
    "mmwave_distance_max",
    "mmwave_distance",
  ]);
  const angle = find("number", [
    "tracking_sensor_angle",
    "ld2450_installation_angle",
    "tracking_installation_angle",
    "installation_angle",
  ]);
  return { slots, targets, signals, mode, range, angle, ids };
}

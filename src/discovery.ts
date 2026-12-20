import { auxiliaryZone, deviceName } from "./devices.ts";
import { nativePolygonSlot } from "./geometry.ts";
import { available, metres, reading } from "./home-assistant.ts";
import type { CardConfig, HomeAssistant, States, Zone } from "./types.ts";

export type Entities = ReturnType<typeof discover>;

export interface Signal {
  name: string;
  shortName?: string;
  entity: string;
  state: string;
  detail?: string;
  measurement?: string;
  sources?: Signal[];
}

type Find = (domain: string, suffixes: string[]) => string | undefined;

type Target = Signal &
  (
    | { slot: number; x: number | undefined; y: number | undefined }
    | { distance: number | undefined }
  );

function targetsFor(find: Find, states: States, detail: string | undefined): Target[] {
  // These modes report X/Y but force every Target Active binary sensor off.
  const positionsOnly = detail === "Targets Position" || detail === "Above + Zone count";
  const targets = [1, 2, 3].flatMap((slot) => {
    const stems = [
      `target_${slot}`,
      `target${slot}`,
      `ld2450_target_${slot}`,
      `tracking_target_${slot}`,
    ];
    const sensor = (suffix: string) =>
      find(
        "sensor",
        stems.map((s) => `${s}_${suffix}`),
      );
    const xId = sensor("x");
    const yId = sensor("y");
    const active = find(
      "binary_sensor",
      stems.flatMap((s) => [s + "_active", s + "_presence", s + "_present"]),
    );
    const flag = active && states[active]?.state;
    const useFlag = !positionsOnly && (flag === "on" || flag === "off");
    const entity = useFlag ? active : (xId ?? yId ?? active);
    if (!entity) return [];
    const x = xId ? metres(states[xId]) : undefined;
    const y = yId ? metres(states[yId]) : undefined;
    // Empty slots are (0, 0). A target directly ahead has X = 0.
    let state = "unavailable";
    if (useFlag) state = flag;
    else if (x !== undefined && y !== undefined) state = x === 0 && y === 0 ? "off" : "on";
    const sources: Signal[] = [];
    // Lower reporting modes can leave old values in the extra sensors.
    if (state === "on" && !positionsOnly && detail !== "Above + Targets active") {
      for (const name of ["Distance", "Angle", "Speed"]) {
        if (name === "Speed" && detail === "Above + Distance and Angle") continue;
        const id = sensor(name.toLowerCase());
        if (!id) continue;
        const source = states[id];
        const value = name === "Distance" ? metres(source) : reading(source);
        if (value === undefined || (name === "Distance" && value <= 0)) continue;
        const unit = name === "Distance" ? "m" : source?.attributes.unit_of_measurement;
        if (!unit) continue;
        const measurement = `${Number(value.toFixed(3))}${unit === "°" || unit === "º" ? "" : " "}${unit}`;
        sources.push({
          name: `Target ${slot} ${name.toLowerCase()}`,
          shortName: name,
          entity: id,
          state: "measurement",
          measurement,
        });
      }
    }
    return [{ name: `Target ${slot}`, slot, x, y, entity, state, sources }];
  });
  if (targets.length) return targets;
  const distance = find("sensor", ["mmwave_target_distance"]);
  if (!distance) return [];
  const active = find("binary_sensor", ["mmwave", "mmwave_presence"]);
  return [
    {
      name: "EP1 target distance",
      distance: metres(states[distance]),
      entity: active ?? distance,
      state: (active && states[active]?.state) ?? "unavailable",
    },
  ];
}

const occupancySensors: [string, string[], string][] = [
  ["mmWave presence", ["mmwave_presence", "mmwave"], "mmWave"],
  ["Static presence", ["static_presence"], "Static"],
  ["Tracking presence", ["tracking_presence", "target_presence"], "Tracking"],
  ["PIR motion", ["motion", "pir"], "PIR"],
];

const zoneLabels = { detection: "Zone", exclusion: "Exclusion Zone", entry: "Entry" };
const zoneOrder = Object.keys(zoneLabels);

function zoneSensor(type: "detection" | "entry", slot: number) {
  const stems =
    type === "entry"
      ? [`entry_${slot}`, `entry_zone_${slot}`, `entry${slot}`]
      : [`zone_${slot}`, `zone${slot}`, `ld2450_zone${slot}`, `tracking_zone_${slot}`];
  return {
    type,
    slot,
    name: `${zoneLabels[type]} ${slot}`,
    suffixes: stems.flatMap((stem) => [`${stem}_presence`, `${stem}_occupancy`]),
  };
}

const zoneSensors = [
  ...[1, 2, 3, 4].map((slot) => zoneSensor("detection", slot)),
  ...[1, 2].map((slot) => zoneSensor("entry", slot)),
];

function remainingTime(seconds: number) {
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${hours ? `${hours}:${pad(minutes)}` : minutes}:${pad(total % 60)} remaining`;
}

const trackingRanges = ["tracking_detection_range", "tracking_max_distance", "ld2450_max_distance"];
const maxDistances = [
  "max_distance",
  "mmwave_max_distance",
  "mmwave_maximum_distance",
  "mmwave_distance_max",
];

export function discover(config: CardConfig, hass?: HomeAssistant, memberIds?: string[]) {
  const { device_id, entity_prefix } = config;
  const device = device_id ? hass?.devices?.[device_id] : undefined;
  const title = config.title || deviceName(device);

  // Track registered entities even if their first state has not arrived yet.
  let tracked = memberIds;
  if (!tracked && device_id && !device?.disabled_by && (device || !hass?.devices)) {
    tracked = Object.keys(hass?.entities ?? {}).filter(
      (id) => hass?.entities?.[id]?.device_id === device_id,
    );
  }
  if (!tracked && entity_prefix && !device_id) {
    tracked = Object.keys(hass?.states ?? {}).filter((id) =>
      id.startsWith(entity_prefix + "_", id.indexOf(".") + 1),
    );
  }

  // Retained drafts must not see states reassigned to another device.
  const states: States = {};
  for (const id of tracked ?? []) {
    const state = hass?.states[id];
    if (state) states[id] = state;
  }
  const ids = Object.keys(states);
  const names = new Map<string, string>();
  if (device_id) {
    for (const id of ids) {
      const name = hass?.entities?.[id]?.name?.toLowerCase().replace(/[^a-z0-9]+/g, "_");
      if (name) names.set(id.split(".")[0] + "." + name, id);
    }
  }

  function find(domain: string, suffixes: string[]) {
    if (!device_id)
      return suffixes.map((s) => `${domain}.${entity_prefix}_${s}`).find((id) => states[id]);

    // ESPHome's entity suffixes survive a device rename. The registry display
    // name can also identify a reading with an individually renamed entity ID.
    for (const suffix of suffixes) {
      const id = ids.find(
        (id) =>
          id.startsWith(domain + ".") &&
          (id === domain + "." + suffix || id.endsWith("_" + suffix)) &&
          (!auxiliaryZone.test(id) || suffix.startsWith("entry")) &&
          (suffix !== "occupancy" || !/(?:^|[._])zone_?\d+_occupancy$/.test(id)),
      );
      if (id) return id;
    }
    if (domain !== "switch") {
      for (const suffix of suffixes) {
        const id = names.get(domain + "." + suffix);
        if (id) return id;
      }
    }
    return undefined;
  }

  const slots = ids
    .flatMap((entity): Zone[] => {
      const slot = nativePolygonSlot(entity, device_id ? undefined : entity_prefix);
      if (!slot) return [];
      const fallback = `${zoneLabels[slot.type]} ${slot.slot}`;
      const label = states[entity]?.attributes.friendly_name?.trim();
      const name =
        !label || /\b(?:zone|exclusion|entry)\s*\d+(?:\s+polygon)?$/i.test(label)
          ? fallback
          : label;
      return [{ entity, name, type: slot.type, slot: slot.slot }];
    })
    .sort(
      (a, b) =>
        zoneOrder.indexOf(a.type) - zoneOrder.indexOf(b.type) ||
        a.slot - b.slot ||
        a.entity.localeCompare(b.entity),
    );

  function binarySignal(name: string, suffixes: string[], shortName = name): Signal | undefined {
    const entity = find("binary_sensor", suffixes);
    if (entity) return { name, shortName, entity, state: states[entity]?.state ?? "unavailable" };
    return undefined;
  }

  const detailId = find("select", ["target_tracking_detail", "tracking_behaviour"]);
  const detail = detailId && states[detailId]?.state;
  const targets = detail === "None" ? [] : targetsFor(find, states, detail);
  const signals: Signal[] = [];
  const occupancy = binarySignal("Overall occupancy", ["occupancy"], "Occupancy");
  const sources: Signal[] = [];
  if (occupancy) signals.push({ ...occupancy, sources });
  for (const sensor of occupancySensors) {
    const signal = binarySignal(...sensor);
    if (!signal) continue;
    // The One can use its mmWave row to display target distance. Keep that reading visible.
    if (occupancy && !targets.some((target) => target.entity === signal.entity))
      sources.push(signal);
    else signals.push(signal);
  }
  const assumed = binarySignal("Assumed presence", ["assumed_present"], "Assumed");
  if (assumed) {
    const id = find("sensor", ["assumed_present_remaining"]);
    const seconds = id ? reading(states[id]) : undefined;
    if (assumed.state === "on" && seconds !== undefined && seconds >= 0)
      assumed.detail = remainingTime(seconds);
    (occupancy ? sources : signals).push(assumed);
  }

  // Use the sensor's own presence timer, even when no target coordinates are available.
  const occupiedZones = new Set<string>();
  const zoneSignals = zoneSensors.flatMap(({ type, slot, name, suffixes }) => {
    const signal = binarySignal(name, suffixes);
    if (!signal) return [];
    const zone = slots.find((z) => z.type === type && z.slot === slot);
    if (zone) {
      // Pro exposes entry presence even for unused doorway slots.
      const polygon = states[zone.entity];
      if (type === "entry" && (!available(polygon) || !polygon?.state.trim())) return [];
      if (signal.state === "on") occupiedZones.add(zone.entity);
    }
    return [signal];
  });
  signals.push(...zoneSignals);
  if (detailId && detail === "None") {
    signals.push({ name: "Target tracking", entity: detailId, state: "disabled" });
  }
  for (const target of targets) {
    if (!signals.some((s) => s.entity === target.entity)) signals.push(target);
  }
  const mode = find("switch", [
    "polygon_zones",
    "polygon_mode",
    "ld2450_polygon_zones",
    "ld2450_polygon_mode",
    "tracking_polygon_zones",
    "tracking_polygon_mode",
  ]);
  // The Pro's static radar has a separate range and cannot locate targets.
  const trackingIds = [find("number", trackingRanges), find("sensor", trackingRanges)].filter(
    (id) => id !== undefined,
  );
  const tracking =
    !!detailId ||
    trackingIds.length > 0 ||
    slots.length > 0 ||
    zoneSignals.length > 0 ||
    targets.some((t) => "slot" in t);
  // A sensor called "mmwave_distance" may report a moving target's distance.
  const ranges = trackingIds.length
    ? trackingIds
    : [find("number", [...maxDistances, "mmwave_distance"]), find("sensor", maxDistances)].filter(
        (id) => id !== undefined,
      );
  const angle = find("number", [
    "tracking_sensor_angle",
    "ld2450_installation_angle",
    "tracking_installation_angle",
    "installation_angle",
  ]);
  return {
    title,
    states,
    slots,
    occupiedZones,
    targets,
    signals,
    mode,
    tracking,
    ranges,
    angle,
    ids: tracked ?? [],
  };
}

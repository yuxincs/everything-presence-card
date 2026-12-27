import { auxiliaryZone, deviceName } from "./devices.ts";
import { nativePolygonSlot } from "./geometry.ts";
import type { CardConfig, HomeAssistant, States, Zone } from "./types.ts";

export interface Sensor {
  entity: string;
  name: string;
  shortName?: string;
}

type Find = (domain: string, suffixes: string[]) => string | undefined;

function targetSensors(find: Find) {
  return [1, 2, 3].flatMap((slot) => {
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

    const fallback = xId ?? yId ?? active;
    if (!fallback) return [];
    const measurements = ["Distance", "Angle", "Speed"].flatMap((shortName) => {
      const metric = shortName.toLowerCase();
      const entity = sensor(metric);
      return entity ? [{ name: `Target ${slot} ${metric}`, shortName, entity }] : [];
    });
    return [{ slot, xId, yId, active, fallback, measurements }];
  });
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

const trackingRanges = ["tracking_detection_range", "tracking_max_distance", "ld2450_max_distance"];
const maxDistances = [
  "max_distance",
  "mmwave_max_distance",
  "mmwave_maximum_distance",
  "mmwave_distance_max",
];

function memberIds({ device_id, entity_prefix }: CardConfig, hass?: HomeAssistant) {
  if (device_id) {
    const device = hass?.devices?.[device_id];
    if (device?.disabled_by || (hass?.devices && !device)) return [];
    return Object.keys(hass?.entities ?? {}).filter(
      (id) => hass?.entities?.[id]?.device_id === device_id,
    );
  }
  if (!entity_prefix) return [];
  const prefix = entity_prefix + "_";
  return Object.keys(hass?.states ?? {}).filter((id) => id.startsWith(prefix, id.indexOf(".") + 1));
}

function registryLookup(ids: string[], registry: HomeAssistant["entities"]): Find {
  const names = new Map<string, string>();
  for (const id of ids) {
    const name = registry?.[id]?.name?.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    if (name) names.set(id.split(".")[0] + "." + name, id);
  }

  return (domain, suffixes) => {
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
  };
}

function zoneSlots(ids: string[], states: States, prefix?: string) {
  return ids
    .flatMap((entity): Zone[] => {
      const slot = nativePolygonSlot(entity, prefix);
      if (!slot) return [];
      const fallback = `${zoneLabels[slot.type]} ${slot.slot}`;
      const label = states[entity]?.attributes.friendly_name?.trim();
      const name =
        !label || /\b(?:zone|exclusion|entry)\s*\d+(?:\s+polygon)?$/i.test(label)
          ? fallback
          : label;
      return [{ entity, name, ...slot }];
    })
    .sort(
      (a, b) =>
        zoneOrder.indexOf(a.type) - zoneOrder.indexOf(b.type) ||
        a.slot - b.slot ||
        a.entity.localeCompare(b.entity),
    );
}

function matchDevice(config: CardConfig, hass: HomeAssistant | undefined, members: string[]) {
  const { device_id, entity_prefix } = config;
  const states = hass?.states ?? {};
  const title = config.title || deviceName(device_id ? hass?.devices?.[device_id] : undefined);
  const ids = members.filter((id) => states[id]);
  const present = new Set(ids);
  const slots = zoneSlots(ids, states, device_id ? undefined : entity_prefix);
  const lookup: Find = device_id
    ? registryLookup(ids, hass?.entities)
    : (domain, suffixes) =>
        suffixes.map((s) => `${domain}.${entity_prefix}_${s}`).find((id) => present.has(id));
  // Only changes to the matched inputs affect what the card displays or can write.
  const watched = new Set(slots.map((zone) => zone.entity));
  const find: Find = (domain, suffixes) => {
    const id = lookup(domain, suffixes);
    if (id) watched.add(id);
    return id;
  };
  function binary(name: string, suffixes: string[], shortName = name): Sensor | undefined {
    const entity = find("binary_sensor", suffixes);
    return entity ? { name, shortName, entity } : undefined;
  }

  const targets = targetSensors(find);
  const distance = targets.length ? undefined : find("sensor", ["mmwave_target_distance"]);
  const active = distance && find("binary_sensor", ["mmwave", "mmwave_presence"]);
  const occupancy = binary("Overall occupancy", ["occupancy"], "Occupancy");
  const presence = occupancySensors
    .map((sensor) => binary(...sensor))
    .filter((s) => s !== undefined);
  const assumed = binary("Assumed presence", ["assumed_present"], "Assumed");
  const remaining = assumed && find("sensor", ["assumed_present_remaining"]);
  const zones = zoneSensors.flatMap(({ type, slot, name, suffixes }) => {
    const signal = binary(name, suffixes);
    if (!signal) return [];
    const zone = slots.find((z) => z.type === type && z.slot === slot);
    return [{ signal, zone }];
  });
  const detailId = find("select", ["target_tracking_detail", "tracking_behaviour"]);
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
    zones.length > 0 ||
    targets.length > 0;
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
    members,
    present,
    watched: [...watched],
    title,
    slots,
    mode,
    tracking,
    ranges,
    angle,
    targets,
    rangeTarget: distance ? { distance, active } : undefined,
    occupancy,
    presence,
    assumed: assumed && { sensor: assumed, remaining },
    zones,
    detailId,
  };
}

export type Device = ReturnType<typeof matchDevice>;

export function resolveDevice(
  config: CardConfig,
  hass?: HomeAssistant,
  snapshot?: { device: Device; states: States },
) {
  const previous = snapshot?.device;
  // With a registry, missing states still belong to the device. Prefix-only
  // dashboards need to check for newly created IDs on each state update.
  const members = config.device_id && previous ? previous.members : memberIds(config, hass);
  if (
    previous &&
    members.length === previous.members.length &&
    members.every((id) => previous.present.has(id) === !!hass?.states[id]) &&
    previous.slots.every(
      ({ entity }) =>
        snapshot.states[entity]?.attributes.friendly_name ===
        hass?.states[entity]?.attributes.friendly_name,
    )
  )
    return previous;
  return matchDevice(config, hass, members);
}

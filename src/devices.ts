import { defaultTitle } from "./config.ts";
import { polygonEntityPattern } from "./geometry.ts";
import type { CardConfig, DeviceEntry, HomeAssistant } from "./types.ts";

export function deviceName(device?: DeviceEntry) {
  return (
    device?.name_by_user?.trim() ||
    device?.name?.trim() ||
    device?.model?.trim() ||
    device?.model_id?.trim() ||
    "Everything Presence"
  );
}

function isProduct(name?: string | null) {
  return !!name && /\beverything\s*presence\s*(one|lite|pro)\b/i.test(name.replace(/[_-]/g, " "));
}

function isPresenceDevice(device: DeviceEntry) {
  if ([device.model, device.model_id, device.name, device.name_by_user].some(isProduct))
    return true;
  return (
    /everything\s*smart\s*(?:technolog(?:y|ies)|home)/i.test(device.manufacturer ?? "") &&
    [device.model, device.model_id].some((name) => /^ep[1lp]$/i.test(name ?? ""))
  );
}

// Entry and exclusion readings can end in the same suffix as a detection zone.
export const auxiliaryZone = /(?:^|[._])(?:entry|exclusion)(?:_zone)?_?\d+_(?:presence|occupancy)$/;

// Find the device behind an existing prefix, or group readings if HA has no registry.
const sources = [
  /^binary_sensor\.([a-z0-9_]+)_(?:mmwave(?:_presence)?|static_presence|tracking_presence|target_presence|assumed_present)$/,
  /^binary_sensor\.([a-z0-9_]+?)_(?:(?:ld2450|tracking)_target_|target_?)[1-3]_(?:active|presence|present)$/,
  /^sensor\.([a-z0-9_]+)_mmwave_target_distance$/,
  /^sensor\.([a-z0-9_]+?)_(?:(?:ld2450|tracking)_target_|target_?)[1-3]_[xy]$/,
  polygonEntityPattern,
  /^binary_sensor\.([a-z0-9_]+?)_(?:(?:ld2450|tracking)_)?zone_?[1-4]_(?:presence|occupancy)$/,
  /^binary_sensor\.([a-z0-9_]+)_occupancy$/,
];

function sourcePrefix(id: string) {
  if (auxiliaryZone.test(id))
    return /^binary_sensor\.([a-z0-9_]+)_entry(?:_zone)?_?[12]_(?:presence|occupancy)$/.exec(
      id,
    )?.[1];
  for (const pattern of sources) {
    const prefix = pattern.exec(id)?.[1];
    if (prefix) return prefix;
  }
  return undefined;
}

export function devicePicker(hass: HomeAssistant | undefined, config: CardConfig) {
  const devices = hass?.devices ?? {};
  const deviceIds = Object.keys(devices);
  const ids = new Set(
    deviceIds.filter((id) => {
      const device = devices[id];
      return device && !device.disabled_by && isPresenceDevice(device);
    }),
  );
  const prefixes = new Set<string>();
  const matching = new Set<string>();
  const registered = Object.keys(hass?.entities ?? {});
  const useStates = !registered.length && !deviceIds.length;
  for (const entity of useStates ? Object.keys(hass?.states ?? {}) : registered) {
    const prefix = sourcePrefix(entity);
    if (!prefix) continue;
    const id = hass?.entities?.[entity]?.device_id;
    if (id) {
      if (devices[id]?.disabled_by || (hass?.devices && !devices[id])) continue;
      if (isProduct(prefix)) ids.add(id);
      if (prefix === config.entity_prefix) matching.add(id);
    } else if (useStates && (isProduct(prefix) || polygonEntityPattern.test(entity))) {
      prefixes.add(prefix);
    }
  }

  // A title edit must never silently switch an ambiguous legacy mapping.
  let selected = config.device_id ?? "";
  if (!selected && config.entity_prefix) {
    const [match] = matching;
    if (matching.size === 1 && match && ids.has(match)) selected = match;
    else {
      prefixes.add(config.entity_prefix);
      selected = `prefix:${config.entity_prefix}`;
    }
  }

  const options = Array.from(ids, (value) => ({ value, label: deviceName(devices[value]) }));
  for (const prefix of prefixes)
    options.push({ value: `prefix:${prefix}`, label: defaultTitle(prefix) });
  if (selected && !options.some((option) => option.value === selected))
    options.push({ value: selected, label: "Unavailable device" });

  // Identical factory names are common when a home has several units.
  function distinguish(suffix: (id: string) => string | null | undefined) {
    const names = options.map(({ label }) => label);
    for (const option of options) {
      if (names.indexOf(option.label) === names.lastIndexOf(option.label)) continue;
      const extra = suffix(option.value);
      if (extra) option.label += ` · ${extra}`;
    }
  }
  distinguish((id) => {
    const area = devices[id]?.area_id;
    return area && hass?.areas?.[area]?.name;
  });
  distinguish((id) => id.slice(-6));
  options.sort((a, b) => a.label.localeCompare(b.label));
  return { options, selected };
}

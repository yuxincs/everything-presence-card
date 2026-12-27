import { resolveDevice, type Device, type Sensor } from "./discovery.ts";
import { available, metres, reading } from "./home-assistant.ts";
import type { CardConfig, HomeAssistant, States } from "./types.ts";

export type Entities = ReturnType<typeof readDevice>;

export interface Signal extends Sensor {
  state: string;
  detail?: string;
  measurement?: string;
  sources?: Signal[];
}

type Target = Signal &
  (
    | { slot: number; x: number | undefined; y: number | undefined }
    | { distance: number | undefined }
  );

function targetDetails(
  measurements: Sensor[],
  states: States,
  detail: string | undefined,
): Signal[] {
  // Lower reporting modes can leave old values in the extra sensors.
  if (detail === "Above + Targets active") return [];
  const sources: Signal[] = [];
  for (const sensor of measurements) {
    const { shortName: name, entity } = sensor;
    if (name === "Speed" && detail === "Above + Distance and Angle") continue;
    const source = states[entity];
    const value = name === "Distance" ? metres(source) : reading(source);
    if (value === undefined || (name === "Distance" && value <= 0)) continue;
    const unit = name === "Distance" ? "m" : source?.attributes.unit_of_measurement;
    if (!unit) continue;
    const measurement = `${Number(value.toFixed(3))}${unit === "°" || unit === "º" ? "" : " "}${unit}`;
    sources.push({
      ...sensor,
      state: "measurement",
      measurement,
    });
  }

  return sources;
}

function targetsFor(device: Device, states: States, detail: string | undefined): Target[] {
  // These modes report X/Y but force every Target Active binary sensor off.
  const positionsOnly = detail === "Targets Position" || detail === "Above + Zone count";
  if (device.rangeTarget) {
    const { distance, active } = device.rangeTarget;
    return [
      {
        name: "EP1 target distance",
        distance: metres(states[distance]),
        entity: active ?? distance,
        state: (active && states[active]?.state) ?? "unavailable",
      },
    ];
  }
  return device.targets.map(({ slot, active, fallback, xId, yId, measurements }) => {
    const flag = active && states[active]?.state;
    const useFlag = !positionsOnly && !!active && (flag === "on" || flag === "off");
    const entity = useFlag ? active : fallback;
    const x = xId ? metres(states[xId]) : undefined;
    const y = yId ? metres(states[yId]) : undefined;
    // Empty slots are (0, 0). A target directly ahead has X = 0.
    let state = "unavailable";
    if (useFlag) state = flag;
    else if (x !== undefined && y !== undefined) state = x === 0 && y === 0 ? "off" : "on";
    const sources =
      state === "on" && !positionsOnly ? targetDetails(measurements, states, detail) : [];
    return { name: `Target ${slot}`, slot, x, y, entity, state, sources };
  });
}

function remainingTime(seconds: number) {
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${hours ? `${hours}:${pad(minutes)}` : minutes}:${pad(total % 60)} remaining`;
}

function readDevice(device: Device, states: States) {
  const { detailId } = device;
  function read(sensor: Sensor): Signal {
    return { ...sensor, state: states[sensor.entity]?.state ?? "unavailable" };
  }
  const detail = detailId && states[detailId]?.state;
  const targets = detail === "None" ? [] : targetsFor(device, states, detail);
  const signals: Signal[] = [];
  const occupancy = device.occupancy && read(device.occupancy);
  const sources: Signal[] = [];
  if (occupancy) signals.push({ ...occupancy, sources });
  for (const sensor of device.presence) {
    const signal = read(sensor);
    // The One can use its mmWave row to display target distance. Keep that reading visible.
    if (occupancy && !targets.some((target) => target.entity === signal.entity))
      sources.push(signal);
    else signals.push(signal);
  }
  if (device.assumed) {
    const assumed = read(device.assumed.sensor);
    const id = device.assumed.remaining;
    const seconds = id ? reading(states[id]) : undefined;
    if (assumed.state === "on" && seconds !== undefined && seconds >= 0)
      assumed.detail = remainingTime(seconds);
    (occupancy ? sources : signals).push(assumed);
  }

  // Use the sensor's own presence timer, even when no target coordinates are available.
  const occupiedZones = new Set<string>();
  const zoneSignals = device.zones.flatMap(({ signal: sensor, zone }) => {
    const signal = read(sensor);
    if (zone) {
      // Pro exposes entry presence even for unused doorway slots.
      const polygon = states[zone.entity];
      if (zone.type === "entry" && (!available(polygon) || !polygon?.state.trim())) return [];
      if (signal.state === "on") occupiedZones.add(zone.entity);
    }
    return [signal];
  });
  if (detailId && detail === "None") {
    signals.push({ name: "Target tracking", entity: detailId, state: "disabled" });
  }
  for (const target of targets) {
    if (!signals.some((s) => s.entity === target.entity)) signals.push(target);
  }
  const groups = [signals, zoneSignals].filter((group) => group.length);
  return { device, states, occupiedZones, targets, occupied: occupancy?.state === "on", groups };
}

// Keep draft writes scoped to the selected device, even after an entity moves.
export function readEntities(
  config: CardConfig,
  hass?: HomeAssistant,
  previous?: Entities,
): Entities {
  const device = resolveDevice(config, hass, previous);
  if (
    previous &&
    device === previous.device &&
    device.watched.every((id) => previous.states[id] === hass?.states[id])
  )
    return previous;
  const states: States = {};
  for (const id of device.watched) {
    const state = hass?.states[id];
    if (state) states[id] = state;
  }
  return readDevice(device, states);
}

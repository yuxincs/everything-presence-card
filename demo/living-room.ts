import type { CardConfig, EntityState, HomeAssistant } from "../src/types.ts";

function state(value: string, unit?: string): EntityState {
  return { state: value, attributes: unit ? { unit_of_measurement: unit } : {} };
}

const config: CardConfig = { device_id: "living-room" };

// X and Y in millimetres for each target, plus the active presence sensors.
export const sampleMs = 400;
const positions = [
  [-4080, 2900, 410, 1300, "entry"],
  [-3760, 2990, 610, 1460, "entry"],
  [-3400, 3030, 800, 1710, "entry"],
  [-3050, 3030, 930, 2020],
  [-2710, 2990, 1030, 2430],
  [-2320, 2970, 1260, 2740],
  [-2000, 3030, 1580, 3010],
  [-1780, 3190, 1800, 3310],
  [-1690, 3470, 1840, 3690, "zones"],
  [-1580, 3790, 1670, 4030, "zones"],
  [-1400, 4050, 1250, 4300, "zones"],
] as const;

function target(slot: number, x: number, y: number, speed: number) {
  const id = `sensor.living_room_target_${slot}`;
  return {
    [`${id}_x`]: state(String(x), "mm"),
    [`${id}_y`]: state(String(y), "mm"),
    [`${id}_distance`]: state(Math.hypot(x, y).toFixed(0), "mm"),
    [`${id}_angle`]: state(((Math.atan2(x, y) * 180) / Math.PI).toFixed(0), "°"),
    [`${id}_speed`]: state(speed.toFixed(2), "m/s"),
  };
}

// Walk back and forth, pausing for one sample at each end.
const route = [...positions.toReversed(), ...positions];
export const movement = route.map(([x1, y1, x2, y2, occupied], i) => {
  const [lastX1, lastY1, lastX2, lastY2] = route.at(i - 1)!;
  return {
    ...target(1, x1, y1, Math.hypot(x1 - lastX1, y1 - lastY1) / sampleMs),
    ...target(2, x2, y2, Math.hypot(x2 - lastX2, y2 - lastY2) / sampleMs),
    "binary_sensor.living_room_zone_1_occupancy": state(occupied === "zones" ? "on" : "off"),
    "binary_sensor.living_room_zone_2_occupancy": state(occupied === "zones" ? "on" : "off"),
    "binary_sensor.living_room_entry_1_presence": state(occupied === "entry" ? "on" : "off"),
  };
});

const states: HomeAssistant["states"] = {
  "binary_sensor.living_room_occupancy": state("on"),
  "binary_sensor.living_room_mmwave": state("on"),
  "binary_sensor.living_room_motion": state("off"),
  "binary_sensor.living_room_zone_3_occupancy": state("off"),
  "binary_sensor.living_room_zone_4_occupancy": state("off"),
  "binary_sensor.living_room_assumed_present": state("off"),
  "binary_sensor.living_room_target_1_active": state("on"),
  "binary_sensor.living_room_target_2_active": state("on"),
  ...movement[0],
  "number.living_room_max_distance": state("6", "m"),
  "switch.living_room_polygon_mode": state("on"),
  "text.living_room_polygon_zone_1": state(
    "-2500:3250;-900:3250;-900:3800;-250:3800;-250:5050;-2500:5050",
  ),
  "text.living_room_polygon_zone_2": state(
    "250:3650;1550:3250;2500:3900;2150:5000;750:5000;250:4500",
  ),
  "text.living_room_polygon_zone_3": state("-4750:3200;-2850:3200;-2850:4100;-3950:4100"),
  "text.living_room_polygon_zone_4": state(
    "2850:3150;4650:3150;4650:3650;3900:3650;3900:4100;2850:4100",
  ),
  "text.living_room_polygon_exclusion_1": state(
    "-4350:1550;-3000:850;-1550:850;-1550:1750;-2600:1750;-2600:2350;-4350:2350",
  ),
  "text.living_room_polygon_exclusion_2": state("1500:1300;2650:750;4350:1600;4350:2300;2150:2300"),
  "text.living_room_polygon_entry_1": state("-900:1300;700:950;900:1750;-700:2100"),
  "text.living_room_polygon_entry_2": state(""),
};

const devices = {
  "living-room": {
    name_by_user: "Living room",
    name: "Everything Presence Lite",
    model: "Everything Presence Lite",
  },
};
const entities = Object.fromEntries(
  Object.keys(states).map((id) => [id, { device_id: "living-room" }]),
);

export const livingRoom = { config, states, devices, entities };

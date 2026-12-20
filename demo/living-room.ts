import type { CardConfig, EntityState, HomeAssistant } from "../src/types.ts";

function state(value: string, unit?: string): EntityState {
  return { state: value, attributes: unit ? { unit_of_measurement: unit } : {} };
}

const config: CardConfig = { device_id: "living-room" };

const states: HomeAssistant["states"] = {
  "binary_sensor.living_room_occupancy": state("on"),
  "binary_sensor.living_room_mmwave": state("on"),
  "binary_sensor.living_room_motion": state("off"),
  "binary_sensor.living_room_zone_1_occupancy": state("on"),
  "binary_sensor.living_room_zone_2_occupancy": state("on"),
  "binary_sensor.living_room_zone_3_occupancy": state("off"),
  "binary_sensor.living_room_zone_4_occupancy": state("off"),
  "binary_sensor.living_room_entry_1_presence": state("off"),
  "binary_sensor.living_room_assumed_present": state("off"),
  "binary_sensor.living_room_target_1_active": state("on"),
  "sensor.living_room_target_1_x": state("-1400", "mm"),
  "sensor.living_room_target_1_y": state("4050", "mm"),
  "sensor.living_room_target_1_distance": state("4285", "mm"),
  "sensor.living_room_target_1_angle": state("-19", "°"),
  "sensor.living_room_target_1_speed": state("0.28", "m/s"),
  "binary_sensor.living_room_target_2_active": state("on"),
  "sensor.living_room_target_2_x": state("1250", "mm"),
  "sensor.living_room_target_2_y": state("4300", "mm"),
  "sensor.living_room_target_2_distance": state("4478", "mm"),
  "sensor.living_room_target_2_angle": state("16", "°"),
  "sensor.living_room_target_2_speed": state("0", "m/s"),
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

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
  "text.living_room_polygon_zone_1": state("-2400:3400;-200:3400;-200:5000;-2400:5000"),
  "text.living_room_polygon_zone_2": state("200:3400;2400:3400;2400:5000;200:5000"),
  "text.living_room_polygon_zone_3": state("-4300:3400;-2750:3400;-2750:4000;-4300:4000"),
  "text.living_room_polygon_zone_4": state("2750:3400;4300:3400;4300:4000;2750:4000"),
  "text.living_room_polygon_exclusion_1": state(
    "-1650:900;-3550:900;-4300:1600;-4300:2400;-1650:2400",
  ),
  "text.living_room_polygon_exclusion_2": state("1650:900;3550:900;4300:1600;4300:2400;1650:2400"),
  "text.living_room_polygon_entry_1": state("-850:1100;850:1100;850:2050;-850:2050"),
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

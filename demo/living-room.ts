import type { CardConfig, EntityState, HomeAssistant } from "../src/types.ts";

function state(value: string, unit?: string): EntityState {
  return { state: value, attributes: unit ? { unit_of_measurement: unit } : {} };
}

function polygon(friendly_name: string, value: string): EntityState {
  return { state: value, attributes: { friendly_name } };
}

const config: CardConfig = { device_id: "living-room" };

const states: HomeAssistant["states"] = {
  "binary_sensor.living_room_occupancy": state("on"),
  "binary_sensor.living_room_mmwave": state("on"),
  "binary_sensor.living_room_motion": state("off"),
  "binary_sensor.living_room_target_1_active": state("on"),
  "sensor.living_room_target_1_x": state("-1850", "mm"),
  "sensor.living_room_target_1_y": state("3100", "mm"),
  "binary_sensor.living_room_target_2_active": state("on"),
  "sensor.living_room_target_2_x": state("1350", "mm"),
  "sensor.living_room_target_2_y": state("4200", "mm"),
  "number.living_room_max_distance": state("6", "m"),
  "switch.living_room_polygon_mode": state("on"),
  "text.living_room_polygon_zone_1": polygon("Sofa", "-3000:1800;-400:1800;-400:4000;-3000:4000"),
  "text.living_room_polygon_zone_2": polygon("Desk", "600:3400;3000:3400;3000:5000;600:5000"),
  "text.living_room_polygon_exclusion_1": polygon("Fan", "1600:1100;2450:1100;2450:2000;1600:2000"),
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

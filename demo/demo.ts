import "../src/everything-presence-card.ts";
import type { EntityState, HomeAssistant } from "../src/types.ts";

function state(value: string, unit?: string): EntityState {
  return { state: value, attributes: unit ? { unit_of_measurement: unit } : {} };
}

const card = document.querySelector("everything-presence-card");
if (!card) throw new Error("Preview card is missing.");

card.setConfig({
  title: "Living room",
  entity_prefix: "living_room",
  bounds: { x_min: -4, x_max: 4, y_max: 6 },
  zones: [
    { name: "Sofa", entity: "text.living_room_polygon_zone_1" },
    { name: "Desk", entity: "text.living_room_polygon_zone_2" },
    { name: "Fan", entity: "text.living_room_polygon_exclusion_1" },
  ],
});

let states: HomeAssistant["states"] = {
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
  "text.living_room_polygon_zone_1": state("-3000:1800;-400:1800;-400:4000;-3000:4000"),
  "text.living_room_polygon_zone_2": state("600:3400;3000:3400;3000:5000;600:5000"),
  "text.living_room_polygon_exclusion_1": state("1600:1100;2450:1100;2450:2000;1600:2000"),
};

// Simulate Home Assistant readback. Reloading the page restores the sample data.
const callService: HomeAssistant["callService"] = (...args) => {
  const [domain, service, data] = args;
  if (domain !== "text" || service !== "set_value") throw new Error("Unsupported preview action.");
  states = { ...states, [data.entity_id]: state(data.value) };
  card.hass = { states, callService };
};

card.addEventListener("hass-more-info", ({ detail: { entityId } }) => {
  window.alert(`${entityId}\n${states[entityId]?.state ?? "Not found"}`);
});
card.hass = { states, callService };

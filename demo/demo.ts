import "../src/everything-presence-card.ts";
import type { HomeAssistant } from "../src/types.ts";
import { livingRoom } from "./living-room.ts";

const card = document.querySelector("everything-presence-card");
if (!card) throw new Error("Preview card is missing.");

card.setConfig(livingRoom.config);
let states = livingRoom.states;

// Simulate Home Assistant readback. Reloading the page restores the sample data.
const callService: HomeAssistant["callService"] = (...args) => {
  const [domain, service, data] = args;
  if (domain !== "text" || service !== "set_value") throw new Error("Unsupported preview action.");
  states = {
    ...states,
    [data.entity_id]: { state: data.value, attributes: states[data.entity_id]?.attributes ?? {} },
  };
  card.hass = { states, callService };
};

card.addEventListener("hass-more-info", ({ detail: { entityId } }) => {
  window.alert(`${entityId}\n${states[entityId]?.state ?? "Not found"}`);
});
card.hass = { states, callService };

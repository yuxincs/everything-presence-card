import { EverythingPresenceCard } from "../src/everything-presence-card.ts";
import type { HomeAssistant } from "../src/types.ts";
import { livingRoom } from "./living-room.ts";

const card = document.querySelector("everything-presence-card");
const dialog = document.querySelector("dialog");
const form = document.querySelector("form");
const edit = document.querySelector("#edit");
if (!card || !dialog || !form || !edit)
  throw new Error("Preview is missing its dashboard controls.");

let config = livingRoom.config;
card.setConfig(config);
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

// The dashboard owns the edit dialog. The card only supplies the editor element.
edit.addEventListener("click", () => {
  const editor = EverythingPresenceCard.getConfigElement();
  let draft = config;
  editor.setConfig(config);
  editor.hass = { states, callService };
  editor.addEventListener("config-changed", ({ detail }) => {
    draft = detail.config;
  });
  form.onsubmit = (event) => {
    if (event.submitter?.getAttribute("value") === "save" && !editor.reportValidity())
      event.preventDefault();
  };
  dialog.returnValue = "";
  dialog.onclose = () => {
    form.onsubmit = null;
    dialog.onclose = null;
    editor.remove();
    if (dialog.returnValue === "save") {
      config = draft;
      card.setConfig(config);
    }
  };
  form.prepend(editor);
  dialog.showModal();
});

import { EverythingPresenceCard } from "../src/everything-presence-card.ts";
import type { HomeAssistant } from "../src/types.ts";
import { livingRoom, movement, sampleMs } from "./living-room.ts";
import { installPreviewTheme } from "./theme.ts";

const styleControls = installPreviewTheme();
const card = document.querySelector("everything-presence-card");
const dialog = document.querySelector("dialog");
const form = document.querySelector("form");
const edit = document.querySelector("#edit");
if (!card || !dialog || !form || !edit)
  throw new Error("Preview is missing its dashboard controls.");

let config = livingRoom.config;
styleControls(card);
card.setConfig(config);
const { devices, entities } = livingRoom;
let states = livingRoom.states;

const report = (changes: HomeAssistant["states"]) => {
  states = { ...states, ...changes };
  card.hass = { states, devices, entities, callService };
};

// Simulate Home Assistant readback. Reloading the page restores the sample data.
const callService: HomeAssistant["callService"] = (...args) => {
  const [domain, service, data] = args;
  if (domain !== "text" || service !== "set_value") throw new Error("Unsupported preview action.");
  report({
    [data.entity_id]: { state: data.value, attributes: states[data.entity_id]?.attributes ?? {} },
  });
};

card.addEventListener("hass-more-info", ({ detail: { entityId } }) => {
  window.alert(`${entityId}\n${states[entityId]?.state ?? "Not found"}`);
});
report({});

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let step = 0;
setInterval(() => {
  if (document.hidden || dialog.open || reducedMotion.matches) return;
  step = (step + 1) % movement.length;
  report(movement[step]!);
}, sampleMs);

// The dashboard owns the edit dialog. The card only supplies the editor element.
edit.addEventListener("click", () => {
  const editor = EverythingPresenceCard.getConfigElement();
  styleControls(editor);
  let draft = config;
  editor.setConfig(config);
  editor.hass = { states, devices, entities, callService };
  editor.addEventListener("config-changed", ({ detail }) => {
    draft = detail.config;
  });
  dialog.returnValue = "";
  dialog.onclose = () => {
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

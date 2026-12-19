import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import type { EverythingPresenceCard } from "../src/everything-presence-card.ts";
import type { CardConfig, EntityState, HomeAssistant, ServiceCall } from "../src/types.ts";
import "./dom.ts";

// Load the exact module served by HACS after installing the browser globals.
await import(new URL("../dist/everything-presence-card.js", import.meta.url).href);

const type = "everything-presence-card";
const state = (value: string, unit?: string): EntityState => ({
  state: value,
  attributes: unit ? { unit_of_measurement: unit } : {},
});

function mount(
  config: CardConfig,
  states: HomeAssistant["states"],
  callService: HomeAssistant["callService"] = () => assert.fail("Unexpected service call"),
) {
  const card = document.createElement(type);
  card.setConfig(config);
  const update = (states: HomeAssistant["states"]) => {
    card.hass = { states, callService };
  };
  update(states);
  const root = card.shadowRoot;
  assert.ok(root);
  const button = (selector: string) => {
    const element = root.querySelector(selector);
    assert.ok(element instanceof window.HTMLButtonElement, `Missing button ${selector}`);
    return element;
  };
  return { card, root, button, update };
}

function text(root: ShadowRoot, selector: string) {
  const element = root.querySelector(selector);
  assert.ok(element, `Missing element ${selector}`);
  return element.textContent;
}

function change(input: Element | null, value: string) {
  assert.ok(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement);
  input.value = value;
  input.dispatchEvent(new window.Event("change", { bubbles: true }));
}

function isCard(ctor: CustomElementConstructor | undefined): ctor is typeof EverythingPresenceCard {
  return (
    ctor !== undefined &&
    "getConfigElement" in ctor &&
    typeof ctor.getConfigElement === "function" &&
    "getStubConfig" in ctor &&
    typeof ctor.getStubConfig === "function"
  );
}

await test("the release module registers the card and an editor that emits only valid configurations", () => {
  const Card = customElements.get(type);
  assert.ok(isCard(Card));
  assert.equal(window.customCards?.filter((entry) => entry.type === type).length, 1);
  const editor = Card.getConfigElement();
  const config = Card.getStubConfig();
  editor.setConfig(config);
  const changes: CardConfig[] = [];
  editor.addEventListener("config-changed", (event) => changes.push(event.detail.config));

  const root = editor.shadowRoot;
  assert.ok(root);
  const field = root.querySelector('[data-key="entity_prefix"]');
  change(field, "sensor.study");
  assert.match(text(root, '[role="alert"]'), /entity_prefix/);
  assert.equal(changes.length, 0);
  change(field, "study");
  assert.deepEqual(changes, [{ ...config, entity_prefix: "study" }]);
  assert.equal(text(root, '[role="alert"]'), "");
});

await test("the editor validates parsed JSON before applying a change", () => {
  const editor = document.createElement("everything-presence-card-editor");
  const config = { title: "Study", entity_prefix: "study" };
  editor.setConfig(config);
  const changes: CardConfig[] = [];
  editor.addEventListener("config-changed", (event) => changes.push(event.detail.config));
  const root = editor.shadowRoot;
  assert.ok(root);
  const targets = root.querySelector('[data-key="targets"]');

  change(targets, '[{"x":"sensor.x","y":"sensor.y","active":42}]');
  assert.match(text(root, '[role="alert"]'), /targets/);
  assert.equal(changes.length, 0);

  change(targets, '[{"distance":"sensor.study_distance","scale":0.01}]');
  assert.deepEqual(changes, [
    { ...config, targets: [{ distance: "sensor.study_distance", scale: 0.01 }] },
  ]);
  assert.equal(text(root, '[role="alert"]'), "");
});

await test("an active target uses the reported axis units and disappears when the room clears", () => {
  const active = "binary_sensor.study_target_1_active";
  const states = {
    [active]: state("on"),
    "sensor.study_target_1_x": state("-1250", "mm"),
    "sensor.study_target_1_y": state("250", "cm"),
  };
  const { card, root, button, update } = mount({ entity_prefix: "study" }, states);
  assert.match(text(root, "[data-xy-target] title"), /X -1\.25, Y 2\.5 m/);
  assert.equal(text(root, ".signal-state"), "Detected");
  let entity: string | undefined;
  card.addEventListener("hass-more-info", (event) => (entity = event.detail.entityId));
  button("[data-more]").click();
  assert.equal(entity, active);

  update({ ...states, [active]: state("off") });
  assert.equal(root.querySelector("[data-xy-target]"), null);
  assert.equal(text(root, ".signal-state"), "Clear");
});

await test("EP1 distance readings render as arcs without inventing a bearing", () => {
  const { root } = mount(
    { entity_prefix: "hall" },
    {
      "binary_sensor.hall_mmwave": state("on"),
      "sensor.hall_mmwave_target_distance": state("150", "cm"),
    },
  );
  assert.match(text(root, "[data-range-target] title"), /1\.5 m · bearing unknown/);
  assert.equal(root.querySelector("[data-xy-target]"), null);
});

await test("a draft uses an empty native slot, requires polygon mode and waits for readback", async () => {
  const mode = "switch.study_polygon_mode";
  const slot = "text.study_polygon_zone_2";
  const states = {
    [mode]: state("off"),
    "text.study_polygon_zone_1": state("unavailable"),
    [slot]: state("unknown"),
  };
  const config: CardConfig = {
    entity_prefix: "study",
    zones: [
      {
        name: "Desk",
        points: [
          [0, 0],
          [1, 0],
          [0, 2],
        ],
      },
    ],
  };
  const calls: ServiceCall[] = [];
  const { root, button, update } = mount(config, states, (...args) => {
    calls.push(args);
  });
  const save = () => button('[data-action="save"]');
  assert.equal(text(root, "[data-write-target] code"), slot);
  assert.ok(save().disabled);
  assert.equal(calls.length, 0);

  button('[data-action="enable-polygons"]').click();
  await setImmediate();
  assert.deepEqual(calls[0], ["switch", "turn_on", { entity_id: mode }]);
  const enabled = { ...states, [mode]: state("on") };
  update(enabled);
  assert.equal(save().disabled, false);
  save().click();
  await setImmediate();
  const value = "0:0;1000:0;0:2000";
  assert.deepEqual(calls[1], ["text", "set_value", { entity_id: slot, value }]);
  assert.ok(save().disabled);
  assert.match(text(root, "[data-zone] option"), /•/);

  update({ ...enabled, [slot]: state(value) });
  assert.doesNotMatch(text(root, "[data-zone] option"), /•/);
  assert.ok(save().disabled);
});

await test("a concurrent device change blocks a write and leaves the draft available for export", () => {
  const id = "text.study_polygon_zone_1";
  const { root, button, update } = mount(
    { entity_prefix: "study" },
    { [id]: state("0:0;1000:0;0:1000") },
  );
  change(root.querySelector('[data-coordinate="1,0"]'), "2.5");
  assert.equal(button('[data-action="save"]').disabled, false);

  update({ [id]: state("0:0;3000:0;0:1000") });
  assert.ok(button('[data-action="save"]').disabled);
  assert.match(text(root, "[data-write-reason]"), /changed while you were editing/);
  button('[data-action="export"]').click();
  const exported = root.querySelector("textarea");
  assert.ok(exported);
  const points: unknown = JSON.parse(exported.value);
  assert.deepEqual(points, [
    [0, 0],
    [2.5, 0],
    [0, 1],
  ]);
});

await test("a rejected Home Assistant service call preserves the editable draft", async () => {
  const { root, button } = mount(
    { entity_prefix: "study" },
    { "text.study_polygon_zone_1": state("0:0;1000:0;0:1000") },
    () => Promise.reject(new Error("Write denied")),
  );
  change(root.querySelector('[data-coordinate="1,0"]'), "2.5");
  button('[data-action="save"]').click();
  await setImmediate();

  assert.equal(text(root, '[role="alert"]'), "Write denied");
  assert.equal(button('[data-action="save"]').disabled, false);
  const x = root.querySelector('[data-coordinate="1,0"]');
  assert.ok(x instanceof HTMLInputElement);
  assert.equal(x.value, "2.5");
});

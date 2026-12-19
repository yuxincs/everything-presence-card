import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { customElements, document, window } from "./dom.js";
import "../dist/everything-presence-card.js";

const type = "everything-presence-card";
const state = (value, unit) => ({ state: value, attributes: { unit_of_measurement: unit } });

function mount(config, states, callService) {
  const card = document.createElement(type);
  card.setConfig(config);
  card.hass = { states, callService };
  return { card, find: (selector) => card.shadowRoot.querySelector(selector) };
}

function change(input, value) {
  input.value = value;
  input.dispatchEvent(new window.Event("change", { bubbles: true }));
}

test("the release module registers the card and an editor that emits only valid configurations", () => {
  const Card = customElements.get(type);
  assert.equal(window.customCards.filter((entry) => entry.type === type).length, 1);
  const editor = Card.getConfigElement();
  const config = Card.getStubConfig();
  editor.setConfig(config);
  const changes = [];
  editor.addEventListener("config-changed", (event) => changes.push(event.detail.config));

  const field = editor.shadowRoot.querySelector('[data-key="entity_prefix"]');
  change(field, "sensor.study");
  assert.match(editor.shadowRoot.querySelector('[role="alert"]').textContent, /entity_prefix/);
  assert.equal(changes.length, 0);
  change(field, "study");
  assert.deepEqual(changes, [{ ...config, entity_prefix: "study" }]);
  assert.equal(editor.shadowRoot.querySelector('[role="alert"]').textContent, "");
});

test("an active target uses the reported axis units and disappears when the room clears", () => {
  const active = "binary_sensor.study_target_1_active";
  const states = {
    [active]: state("on"),
    "sensor.study_target_1_x": state("-1250", "mm"),
    "sensor.study_target_1_y": state("250", "cm"),
  };
  const { card, find } = mount({ entity_prefix: "study" }, states);
  assert.match(find("[data-xy-target] title").textContent, /X -1\.25, Y 2\.5 m/);
  assert.equal(find(".signal-state").textContent, "Detected");
  let entity;
  card.addEventListener("hass-more-info", (event) => (entity = event.detail.entityId));
  find("[data-more]").click();
  assert.equal(entity, active);

  card.hass = { states: { ...states, [active]: state("off") } };
  assert.equal(find("[data-xy-target]"), null);
  assert.equal(find(".signal-state").textContent, "Clear");
});

test("EP1 distance readings render as arcs without inventing a bearing", () => {
  const { find } = mount(
    { entity_prefix: "hall" },
    {
      "binary_sensor.hall_mmwave": state("on"),
      "sensor.hall_mmwave_target_distance": state("150", "cm"),
    },
  );
  assert.match(find("[data-range-target] title").textContent, /1\.5 m · bearing unknown/);
  assert.equal(find("[data-xy-target]"), null);
});

test("a draft uses an empty native slot, requires polygon mode and waits for readback", async (t) => {
  const mode = "switch.study_polygon_mode";
  const slot = "text.study_polygon_zone_2";
  const states = {
    [mode]: state("off"),
    "text.study_polygon_zone_1": state("unavailable"),
    [slot]: state("unknown"),
  };
  const config = {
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
  const callService = t.mock.fn();
  const { card, find } = mount(config, states, callService);
  const save = () => find('[data-action="save"]');
  assert.equal(find("[data-write-target] code").textContent, slot);
  assert.ok(save().disabled);
  assert.equal(callService.mock.callCount(), 0);

  find('[data-action="enable-polygons"]').click();
  await setImmediate();
  assert.deepEqual(callService.mock.calls[0].arguments, ["switch", "turn_on", { entity_id: mode }]);
  const enabled = { ...states, [mode]: state("on") };
  card.hass = { states: enabled, callService };
  assert.equal(save().disabled, false);
  save().click();
  await setImmediate();
  const value = "0:0;1000:0;0:2000";
  assert.deepEqual(callService.mock.calls[1].arguments, [
    "text",
    "set_value",
    { entity_id: slot, value },
  ]);
  assert.ok(save().disabled);
  assert.match(find("[data-zone] option").textContent, /•/);

  card.hass = { states: { ...enabled, [slot]: state(value) }, callService };
  assert.doesNotMatch(find("[data-zone] option").textContent, /•/);
  assert.ok(save().disabled);
});

test("a concurrent device change blocks a write and leaves the draft available for export", () => {
  const id = "text.study_polygon_zone_1";
  const { card, find } = mount({ entity_prefix: "study" }, { [id]: state("0:0;1000:0;0:1000") });
  change(find('[data-coordinate="1,0"]'), "2.5");
  assert.equal(find('[data-action="save"]').disabled, false);

  card.hass = { states: { [id]: state("0:0;3000:0;0:1000") } };
  assert.ok(find('[data-action="save"]').disabled);
  assert.match(find("[data-write-reason]").textContent, /changed while you were editing/);
  find('[data-action="export"]').click();
  assert.deepEqual(JSON.parse(find("textarea").value), [
    [0, 0],
    [2.5, 0],
    [0, 1],
  ]);
});

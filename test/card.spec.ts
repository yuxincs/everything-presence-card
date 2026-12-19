import { expect, test, type Locator } from "@playwright/test";
import lite from "../testdata/lite.json" with { type: "json" };
import one from "../testdata/one.json" with { type: "json" };
import { openDashboard } from "./home-assistant.ts";

const liteConfig = { entity_prefix: "everything_presence_lite" };
const oneConfig = { entity_prefix: "everything_presence_one" };

async function change(field: Locator, value: string) {
  await field.fill(value);
  await field.press("Tab");
}

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
});

test("a Lite target appears, moves and clears as device readings arrive", async ({ page }) => {
  const ha = await openDashboard(page, { config: liteConfig, states: lite.clear });
  const radar = page.getByRole("img", { name: /Radar coverage/ });
  const target = radar.locator("[data-xy-target] circle");
  const signals = page.getByRole("complementary", { name: "Presence detection signals" });
  await expect(signals.getByText("Clear")).toBeVisible();
  await expect(target).toHaveCount(0);

  await ha.report(lite.detected);
  await expect(signals.getByText("Detected")).toBeVisible();
  await expect(radar).toHaveAccessibleDescription("Target 1: X -3.429, Y 4.264 m");
  await expect(target).toBeVisible();
  const before = await target.boundingBox();

  await ha.report(lite.moved);
  await expect(radar).toHaveAccessibleDescription("Target 1: X -3.336, Y 4.338 m");
  const after = await target.boundingBox();
  if (!before || !after) throw new Error("Expected the target on the map");
  expect(after.x).toBeGreaterThan(before.x);
  expect(after.y).toBeLessThan(before.y);

  await signals.getByRole("button", { name: "Target 1" }).click();
  expect(await ha.moreInfo()).toBe("binary_sensor.everything_presence_lite_target_1_active");
  await ha.report(lite.clear);
  await expect(signals.getByText("Clear")).toBeVisible();
  await expect(target).toHaveCount(0);
  expect(await ha.calls()).toEqual([]);
});

test("explicit coordinates still update outside the device prefix", async ({ page }) => {
  const ha = await openDashboard(page, {
    config: {
      entity_prefix: "office",
      targets: [
        {
          name: "Desk",
          x: "sensor.everything_presence_lite_target_1_x",
          y: "sensor.everything_presence_lite_target_1_y",
          scale: 0.001,
        },
      ],
    },
    states: lite.detected,
  });
  const radar = page.getByRole("img");
  await expect(radar).toHaveAccessibleDescription("Desk: X -3.429, Y 4.264 m");
  await ha.report(lite.moved);
  await expect(radar).toHaveAccessibleDescription("Desk: X -3.336, Y 4.338 m");
});

test("the One shows separate occupancy, mmWave and PIR readings and the configured range", async ({
  page,
}) => {
  const ha = await openDashboard(page, { config: oneConfig, states: one.signals });
  const radar = page.getByRole("img");
  await expect(radar.getByText(/12 m configured/)).toBeVisible();
  await expect(radar.locator("[data-range-target], [data-xy-target]")).toHaveCount(0);
  for (const [name, status] of [
    ["Overall occupancy", "Clear"],
    ["mmWave presence", "Detected"],
    ["PIR motion", "Clear"],
  ] as const) {
    const signal = page
      .locator("[data-presence]")
      .filter({ has: page.getByRole("button", { name }) });
    await expect(signal.getByText(status)).toBeVisible();
  }
  await page.getByRole("button", { name: "Overall occupancy" }).click();
  expect(await ha.moreInfo()).toBe("binary_sensor.everything_presence_one_occupancy");
});

test("a One distance appears as an arc with unknown bearing", async ({ page }) => {
  await openDashboard(page, { config: oneConfig, states: one.distance });
  const radar = page.getByRole("img");
  await expect(radar).toHaveAccessibleDescription(/2\.73 m · bearing unknown/);
  await expect(radar.locator("[data-range-target]")).toBeVisible();
  await expect(radar.locator("[data-xy-target]")).toHaveCount(0);
});

test("the dashboard editor keeps the last valid configuration and updates the preview", async ({
  page,
}) => {
  await openDashboard(page, { states: { ...one.signals, ...lite.detected }, edit: true });
  const editor = page.locator("everything-presence-card-editor");
  const error = editor.getByRole("alert");
  const prefix = editor.getByRole("textbox", { name: /Entity prefix/ });
  const targets = editor.getByRole("textbox", { name: /Live targets/ });
  await expect(page.getByRole("button", { name: "PIR motion" })).toBeVisible();

  await change(prefix, "sensor.everything_presence_lite");
  await expect(error).toContainText("entity_prefix");
  await expect(page.getByRole("button", { name: "PIR motion" })).toBeVisible();
  await change(prefix, liteConfig.entity_prefix);
  await expect(error).toBeEmpty();
  await expect(page.getByRole("img")).toHaveAccessibleDescription(/Target 1: X -3\.429/);

  await change(targets, '[{"distance":42}]');
  await expect(error).toContainText("targets");
  await expect(page.locator("[data-xy-target]")).toBeVisible();
  await change(targets, "[]");
  await expect(error).toBeEmpty();
  await expect(page.locator("[data-xy-target]")).toHaveCount(0);
  await change(editor.getByRole("textbox", { name: "Title" }), "Office");
  await expect(page.getByRole("heading", { name: "Office" })).toBeVisible();
});

// These writable entities and user-defined polygons are test inputs, separate from the recordings.
const mode = "switch.everything_presence_lite_polygon_mode";
const slot = "text.everything_presence_lite_polygon_zone_2";
const entityState = (state: string) => ({ state, attributes: {} });

test("a helper write is confirmed while another zone has unsaved edits", async ({ page }) => {
  const helper = "input_text.office_zone";
  const ha = await openDashboard(page, {
    config: { ...liteConfig, zones: [{ name: "Helper", entity: helper }] },
    states: {
      ...lite.clear,
      [helper]: entityState("[[0,1],[1,1],[0,3]]"),
      [slot]: entityState("0:1000;1000:1000;0:3000"),
    },
  });
  const zones = page.getByRole("combobox", { name: "Zone" });
  const x = page.getByRole("spinbutton", { name: "Vertex 2 X" });
  const write = page.getByRole("button", { name: "Write polygon" });
  await change(x, "2.5");
  await write.click();
  const value = "[[0,1],[2.5,1],[0,3]]";
  await zones.selectOption({ label: "Zone 2 · detection" });
  await change(x, "4");
  await ha.report({ [helper]: entityState(value) });
  await expect(zones.locator("option")).toHaveText(["Helper · detection", "Zone 2 · detection •"]);
  await expect(x).toHaveValue("4");
  await expect(write).toBeEnabled();
  await zones.selectOption({ label: "Helper · detection" });
  await expect(x).toHaveValue("2.5");
  await expect(write).toBeDisabled();
  expect(await ha.calls()).toEqual([["input_text", "set_value", { entity_id: helper, value }]]);
});

test("a configured draft keeps its points when an empty slot appears later", async ({ page }) => {
  const ha = await openDashboard(page, {
    config: {
      ...liteConfig,
      zones: [
        {
          name: "Desk",
          points: [
            [0, 1],
            [2, 1],
            [0, 3],
          ],
        },
      ],
    },
    states: lite.detected,
  });
  const write = page.getByRole("button", { name: "Write polygon" });
  await expect(write).toBeDisabled();
  await ha.report({ [slot]: entityState("unknown") });
  await expect(page.getByRole("spinbutton", { name: "Vertex 2 X" })).toHaveValue("2");
  await write.click();
  expect(await ha.calls()).toEqual([
    ["text", "set_value", { entity_id: slot, value: "0:1000;2000:1000;0:3000" }],
  ]);
});

test("draw a polygon in an empty slot and wait for the device to confirm the write", async ({
  page,
  hasTouch,
}) => {
  const ha = await openDashboard(page, {
    config: { ...liteConfig, zones: [{ name: "Desk" }] },
    states: {
      ...lite.clear,
      [mode]: entityState("off"),
      "text.everything_presence_lite_polygon_zone_1": entityState("unavailable"),
      [slot]: entityState("unknown"),
    },
  });
  const write = page.getByRole("button", { name: "Write polygon" });
  const selected = page.getByRole("combobox", { name: "Zone" }).locator("option:checked");
  await expect(selected).toHaveText("Desk · detection");
  await expect(page.getByText(slot, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Draw polygon" }).click();
  const radar = page.getByRole("img");
  const box = await radar.boundingBox();
  if (!box) throw new Error("Expected a drawable radar map");
  for (const [x, y] of [
    [0.28, 0.7],
    [0.72, 0.7],
    [0.5, 0.3],
  ] as const) {
    const position = { x: box.width * x, y: box.height * y };
    if (hasTouch) await radar.tap({ position });
    else await radar.click({ position });
  }
  await page.getByRole("button", { name: "Finish drawing" }).click();
  await expect(page.getByText("3/20 vertices")).toBeVisible();

  // Snap the approximate pointer positions to exact metre values using the keyboard.
  for (const [index, point] of [
    [-4, 2],
    [4, 2],
    [0, 6],
  ].entries()) {
    for (const [axis, value] of point.entries()) {
      const field = page.getByRole("spinbutton", {
        name: `Vertex ${index + 1} ${axis === 0 ? "X" : "Y"}`,
      });
      expect(Number(await field.inputValue())).toBeCloseTo(value, 0);
      await change(field, String(value));
    }
  }
  await expect(write).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText("Enable polygon mode");
  expect(await ha.calls()).toEqual([]);

  await page.getByRole("button", { name: "Enable polygon mode" }).click();
  const enable = ["switch", "turn_on", { entity_id: mode }];
  expect(await ha.calls()).toEqual([enable]);
  await expect(write).toBeDisabled();
  await ha.report({ [mode]: entityState("on") });
  await write.click();
  const value = "-4000:2000;4000:2000;0:6000";
  expect(await ha.calls()).toEqual([enable, ["text", "set_value", { entity_id: slot, value }]]);
  await expect(write).toBeDisabled();
  await expect(selected).toContainText("•");
  await ha.report(lite.detected);
  await expect(selected).toContainText("•");
  await ha.report({ [slot]: entityState(value) });
  await expect(selected).toHaveText("Desk · detection");
  await expect(write).toBeDisabled();
});

test("a concurrent device edit blocks overwriting and allows export before reload", async ({
  page,
}) => {
  const ha = await openDashboard(page, {
    config: liteConfig,
    states: { ...lite.detected, [slot]: entityState("0:1000;1000:1000;0:3000") },
  });
  const x = page.getByRole("spinbutton", { name: "Vertex 2 X" });
  const write = page.getByRole("button", { name: "Write polygon" });
  await change(x, "2");
  await expect(write).toBeEnabled();
  await x.fill("2.5");
  await ha.report({ [slot]: entityState("0:1000;3000:1000;0:3000") });
  await expect(x).toBeFocused();
  await x.press("Tab");
  await expect(page.getByRole("alert")).toContainText("changed while you were editing");
  await expect(write).toBeDisabled();
  await page.getByRole("button", { name: "Export points & zone" }).click();
  const points = page.getByRole("textbox", { name: "Points (metres)" });
  const exported: unknown = JSON.parse(await points.inputValue());
  expect(exported).toEqual([
    [0, 1],
    [2.5, 1],
    [0, 3],
  ]);

  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Reload" }).click();
  await expect(x).toHaveValue("3");
  await expect(points).toHaveCount(0);
  await expect(write).toBeDisabled();
  expect(await ha.calls()).toEqual([]);
});

test("a dragged vertex survives a rejected write and can be corrected and retried", async ({
  page,
}) => {
  const ha = await openDashboard(page, {
    config: liteConfig,
    states: { ...lite.clear, [slot]: entityState("0:1000;1000:1000;0:3000") },
  });
  const vertex = page.locator('[data-vertex="1"]');
  const x = page.getByRole("spinbutton", { name: "Vertex 2 X" });
  const write = page.getByRole("button", { name: "Write polygon" });
  const box = await vertex.boundingBox();
  if (!box) throw new Error("Expected a draggable vertex");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 50, box.y, { steps: 5 });
  await page.mouse.up();
  const dragged = await x.inputValue();
  expect(Number(dragged)).toBeGreaterThan(1);

  await ha.rejectNext("Write denied");
  await write.click();
  await expect(page.getByRole("alert")).toHaveText("Write denied");
  await expect(x).toHaveValue(dragged);
  await change(x, "2");
  await change(page.getByRole("spinbutton", { name: "Vertex 2 Y" }), "1");
  await write.click();
  const calls = await ha.calls();
  expect(calls).toHaveLength(2);
  expect(calls[1]).toEqual([
    "text",
    "set_value",
    { entity_id: slot, value: "0:1000;2000:1000;0:3000" },
  ]);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("invalid edits are blocked before writing to the selected exclusion", async ({ page }) => {
  const exclusion = "text.everything_presence_lite_polygon_exclusion_1";
  const ha = await openDashboard(page, {
    config: liteConfig,
    states: {
      ...lite.detected,
      [slot]: entityState("unknown"),
      [exclusion]: entityState("-1000:1000;1000:1000;1000:3000;-1000:3000"),
    },
  });
  await page
    .getByRole("combobox", { name: "Zone" })
    .selectOption({ label: "Exclusion 1 · exclusion" });
  const x = page.getByRole("spinbutton", { name: "Vertex 2 X" });
  const write = page.getByRole("button", { name: "Write polygon" });
  const error = page.getByRole("alert");
  await change(x, "-2");
  await expect(error).toContainText("edges must not cross");
  await expect(write).toBeDisabled();
  await change(x, "-0.9996");
  await expect(error).toContainText("after rounding to millimetres");
  await expect(write).toBeDisabled();
  expect(await ha.calls()).toEqual([]);

  await change(x, "2");
  await expect(error).toHaveCount(0);
  await write.click();
  expect(await ha.calls()).toEqual([
    [
      "text",
      "set_value",
      { entity_id: exclusion, value: "-1000:1000;2000:1000;1000:3000;-1000:3000" },
    ],
  ]);
});

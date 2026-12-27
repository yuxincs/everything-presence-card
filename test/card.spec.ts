import { expect, test, type Locator, type Page } from "@playwright/test";
import lite from "./testdata/lite.json" with { type: "json" };
import one from "./testdata/one.json" with { type: "json" };
import { installDashboardPickers, openDashboard } from "./home-assistant.ts";
import { proName, proStates } from "./pro.ts";

const liteConfig = { entity_prefix: "everything_presence_lite" };
const oneConfig = { entity_prefix: "everything_presence_one" };
const liteEntity = "binary_sensor.everything_presence_lite_target_1_active";
const oneEntity = "binary_sensor.everything_presence_one_occupancy";

async function change(field: Locator, value: string) {
  await field.fill(value);
  await field.press("Tab");
}

async function showSignals(page: Page) {
  await page.getByRole("button", { name: "Signals", exact: true }).click();
  return page.getByRole("complementary", { name: "Presence detection signals" });
}

async function openZones(page: Page) {
  await page.getByRole("button", { name: "Edit zones", exact: true }).click();
  return page.getByRole("combobox", { name: "Zone" });
}

async function editCoordinates(page: Page) {
  await page.getByRole("button", { name: "Edit zone", exact: true }).click();
  await page.getByRole("button", { name: "Coordinates" }).click();
}

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
});

test("a Lite target appears, moves and clears as device readings arrive", async ({ page }) => {
  const ha = await openDashboard(page, { config: liteConfig, states: lite.clear });
  const radar = page.getByRole("img", { name: /Radar coverage/ });
  const target = radar.locator("[data-xy-target]");
  const signals = await showSignals(page);
  const signal = signals.getByRole("button", { name: "Target 1" });
  await expect(radar.getByText("≈6 m · 120°")).toBeVisible();
  await expect(signal).toBeVisible();
  await expect(signal).toContainText("Clear");
  await expect(target).toHaveCount(0);

  await ha.report(lite.detected);
  await expect(signal).toContainText("Detected");
  await expect(radar).toHaveAccessibleDescription("Target 1: X -3.429, Y 4.264 m");
  await expect(target).toBeVisible();
  const before = await target.boundingBox();

  await ha.report(lite.moved);
  await expect(radar).toHaveAccessibleDescription("Target 1: X -3.336, Y 4.338 m");
  await expect(signals.getByText("X -3.336, Y 4.338 m")).toBeVisible();
  const after = await target.boundingBox();
  if (!before || !after) throw new Error("Expected the target on the map");
  expect(after.x).toBeGreaterThan(before.x);
  expect(after.y).toBeLessThan(before.y);

  await signal.click();
  expect(await ha.moreInfo()).toBe(liteEntity);
  await ha.report(lite.clear);
  await expect(signal).toContainText("Clear");
  await expect(target).toHaveCount(0);
  expect(await ha.calls()).toEqual([]);
});

test("the One shows separate occupancy, mmWave and PIR readings and the configured range", async ({
  page,
}) => {
  const ha = await openDashboard(page, { config: oneConfig, states: one.signals });
  const radar = page.getByRole("img");
  await expect(radar.getByText("12 m", { exact: true })).toBeVisible();
  await expect(radar.locator("[data-range-target], [data-xy-target]")).toHaveCount(0);
  await showSignals(page);
  const details = page.getByRole("button", { name: "Occupancy details" });
  const motion = page.getByRole("button", { name: "PIR motion" });
  await expect(details).toHaveAttribute("aria-expanded", "false");
  await expect(motion).toBeHidden();
  await details.press("Enter");
  await expect(details).toHaveAttribute("aria-expanded", "true");
  for (const [name, status] of [
    ["Overall occupancy", "Clear"],
    ["mmWave presence", "Detected"],
    ["PIR motion", "Clear"],
  ] as const) {
    const signal = page.getByRole("button", { name });
    await expect(signal).toBeVisible();
    await expect(signal).toContainText(status);
  }
  await page.getByRole("button", { name: "Overall occupancy" }).click();
  expect(await ha.moreInfo()).toBe(oneEntity);
  await details.press("Space");
  await expect(details).toBeFocused();
  await expect(motion).toBeHidden();
  await ha.report({ "binary_sensor.everything_presence_one_pir": entityState("on") });
  await expect(details).toHaveAttribute("aria-expanded", "false");
  await details.click();
  await expect(motion).toHaveAccessibleDescription("Detected");
  await motion.click();
  expect(await ha.moreInfo()).toBe("binary_sensor.everything_presence_one_pir");
  expect(await ha.calls()).toEqual([]);
});

test("a One distance appears as an arc with unknown bearing", async ({ page }) => {
  await openDashboard(page, { config: oneConfig, states: one.distance });
  const radar = page.getByRole("img");
  await expect(radar).toHaveAccessibleDescription(/2\.73 m · bearing unknown/);
  await expect(radar.locator("[data-range-target]")).toBeVisible();
  await expect(radar.locator("[data-xy-target]")).toHaveCount(0);
  await showSignals(page);
  await expect(page.getByRole("button", { name: "Occupancy details" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "mmWave presence" })).toContainText("2.73 m");
});

test("sensor readings stay accessible when Occupancy or a zone arrives late", async ({ page }) => {
  const ha = await openDashboard(page, {
    config: liteConfig,
    states: {
      "binary_sensor.everything_presence_lite_mmwave": entityState("on"),
      "binary_sensor.everything_presence_lite_zone_1_occupancy": entityState("on"),
    },
  });
  const details = page.getByRole("button", { name: "Occupancy details" });
  const mmWave = page.getByRole("button", { name: "mmWave presence" });
  await expect(page.getByRole("img").getByText("≈6 m · 120°")).toBeVisible();
  await showSignals(page);
  await expect(details).toHaveCount(0);
  await expect(mmWave).toBeVisible();
  await ha.report({ "binary_sensor.everything_presence_lite_occupancy": entityState("on") });
  await expect(mmWave).toBeHidden();
  await details.click();
  await ha.report({
    "binary_sensor.everything_presence_lite_zone_4_occupancy": entityState("off"),
  });
  await expect(details).toHaveAttribute("aria-expanded", "true");
  await expect(mmWave).toBeVisible();
  await expect(page.getByRole("button", { name: "Zone 4" })).toHaveAccessibleDescription("Clear");
  expect(await ha.calls()).toEqual([]);
});

// Writable slots and their polygons are test inputs, separate from the device recordings.
const mode = "switch.everything_presence_lite_polygon_mode";
const firstSlot = "text.everything_presence_lite_polygon_zone_1";
const slot = "text.everything_presence_lite_polygon_zone_2";
const entityState = (state: string) => ({ state, attributes: {} });

function ownedBy(device_id: string, states: Record<string, unknown>) {
  return Object.fromEntries(Object.keys(states).map((id) => [id, { device_id }]));
}

function openPro(
  page: Page,
  readings: Record<string, string>,
  userData: Record<string, unknown> = {},
) {
  const states = proStates(readings);
  return openDashboard(page, {
    config: { device_id: "pro" },
    devices: { pro: { name: proName } },
    entities: ownedBy("pro", states),
    states,
    userData,
  });
}

test("a zone can be selected while a moving target updates the radar", async ({ page }) => {
  const ha = await openPro(page, {
    target_1_x: "-1000",
    target_1_y: "2000",
    polygon_zone_1: "unknown",
    polygon_entry_1: "500:1000;3500:1000;3500:3000;500:3000",
    entry_1_presence: "off",
  });
  const radar = page.getByRole("img");
  await radar.locator(".entry polygon").hover();
  await page.mouse.down();
  await ha.report(proStates({ target_1_x: "750", entry_1_presence: "on" }));
  await page.mouse.up();

  await expect(radar).toHaveAccessibleDescription("Target 1: X 0.75, Y 2 m; Entry 1 occupied");
  await expect(page.getByRole("combobox", { name: "Zone" }).locator("option:checked")).toHaveText(
    "Entry 1",
  );
  expect(await ha.calls()).toEqual([]);
});

test("tapping a moving target opens its latest readings", async ({ page }) => {
  const ha = await openPro(page, {
    target_1_x: "0",
    target_1_y: "2500",
    target_1_speed: "0.18",
  });
  await page.locator("[data-xy-target]").hover();
  await page.mouse.down();
  await ha.report(proStates({ target_1_x: "30", target_1_speed: "0.22" }));
  await page.mouse.up();

  await expect(page.getByRole("button", { name: "Target 1 speed" })).toContainText("0.22 m/s");
  await expect(page.getByRole("img")).toHaveAccessibleDescription("Target 1: X 0.03, Y 2.5 m");
  expect(await ha.calls()).toEqual([]);
});

test("opening target readings keeps the grid and all saved zones visible", async ({
  page,
  hasTouch,
}) => {
  const ha = await openPro(page, {
    occupancy: "on",
    tracking_detection_range: "600",
    target_1_x: "0",
    target_1_y: "3000",
    target_1_speed: "0.28",
    zone_1_presence: "on",
    polygon_zone_1: "-2000:2000;2000:2000;2000:4000;-2000:4000",
    polygon_exclusion_1: "-3000:1000;-1000:1000;-2000:1500",
    polygon_entry_1: "1000:500;2500:500;2500:1200;1000:1200",
  });
  const press = (item: Locator) => (hasTouch ? item.tap() : item.click());
  const radar = page.getByRole("img");
  const signals = page.getByRole("button", { name: "Signals", exact: true });
  const picker = page.getByRole("combobox", { name: "Zone" });
  const exclusion = radar.locator(".exclusion polygon");
  async function expectMapLayers() {
    await expect(radar.locator('rect[fill="url(#grid)"]')).toBeVisible();
    const axes = radar.locator("g.axis");
    await expect(axes).toBeVisible();
    await expect(axes.getByText("-6", { exact: true })).toBeVisible();
    // Both axes reach the configured six-metre limit.
    await expect(axes.getByText("6", { exact: true })).toHaveCount(2);
    await expect(radar.locator(".detection polygon")).toBeVisible();
    await expect(radar.locator(".entry polygon")).toBeVisible();
    await expect(exclusion).toBeVisible();
    await expect(exclusion).toHaveCSS("fill", /#exclude/);
  }

  await expect(page.getByRole("banner")).toContainText("Occupied · 1 target");
  await expect(signals).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("complementary")).toBeHidden();
  await expect(picker).toBeHidden();
  await expectMapLayers();
  await press(radar.locator("[data-xy-target]"));
  await expect(signals).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Target 1 speed" })).toContainText("0.28 m/s");
  await expect(picker).toBeHidden();
  await expectMapLayers();
  await signals.press("Enter");
  await expect(signals).toBeFocused();
  await expect(signals).toHaveAttribute("aria-expanded", "false");
  await expectMapLayers();
  await press(radar.getByText("Zone 1", { exact: true }));
  await expect(picker.locator("option:checked")).toHaveText("Zone 1");
  await expect(exclusion).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(picker).toBeHidden();
  await expect(signals).toHaveAttribute("aria-expanded", "false");
  await press(exclusion);
  await expect(picker.locator("option:checked")).toHaveText("Exclusion Zone 1");
  await page.getByRole("button", { name: "Edit zone", exact: true }).click();
  await expect(radar.locator("[data-vertex]")).toHaveCount(3);
  expect(await ha.calls()).toEqual([]);
});

function openSignalCard(page: Page, userData: Record<string, unknown> = {}) {
  return openPro(
    page,
    {
      occupancy: "on",
      mmwave_presence: "on",
      target_1_x: "0",
      target_1_y: "3000",
      target_1_speed: "0.28",
      polygon_zone_1: "-2000:2000;2000:2000;2000:4000;-2000:4000",
    },
    userData,
  );
}

test("Signals and individual details remember independent choices across reloads", async ({
  page,
}) => {
  let ha = await openSignalCard(page);
  const signals = page.getByRole("button", { name: "Signals", exact: true });
  const target = page.getByRole("button", { name: "Target 1 details" });
  const mmWave = page.getByRole("button", { name: "mmWave presence" });
  await showSignals(page);
  await page.getByRole("button", { name: "Occupancy details" }).click();
  await target.click();
  expect(await ha.calls()).toEqual([]);

  ha = await openSignalCard(page, await ha.userData());
  await expect(signals).toHaveAttribute("aria-expanded", "true");
  await expect(mmWave).toBeVisible();
  await expect(page.getByRole("button", { name: "Target 1 speed" })).toBeVisible();
  await target.click();
  await page.getByRole("banner").getByRole("button").click();
  expect(await ha.calls()).toEqual([]);

  ha = await openSignalCard(page, await ha.userData());
  await expect(signals).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("complementary")).toBeHidden();
  await signals.click();
  await expect(mmWave).toBeVisible();
  await expect(target).toHaveAttribute("aria-expanded", "false");
  expect(await ha.calls()).toEqual([]);
});

test("a radar shortcut survives reload while the zone editor and draft stay temporary", async ({
  page,
}) => {
  const ha = await openSignalCard(page);
  await page.getByRole("img").locator("[data-xy-target]").click();
  await openZones(page);
  await editCoordinates(page);
  const x = page.getByRole("spinbutton", { name: "Vertex 1 X" });
  await change(x, "-1");
  await expect(page.getByRole("button", { name: "Apply" })).toBeEnabled();
  expect(await ha.calls()).toEqual([]);

  const restored = await openSignalCard(page, await ha.userData());
  await expect(page.getByRole("button", { name: "Target 1 speed" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Zone" })).toBeHidden();
  await openZones(page);
  await editCoordinates(page);
  await expect(x).toHaveValue("-2");
  await expect(page.getByRole("button", { name: "Apply" })).toBeDisabled();
  expect(await restored.calls()).toEqual([]);
});

test("a delayed preference and failed saves cannot undo a newer choice", async ({ page }) => {
  const ha = await openSignalCard(page);
  const signals = page.getByRole("button", { name: "Signals", exact: true });
  await signals.click();
  const reply = await page.evaluateHandle(() => {
    const host = window.homeAssistant;
    const callWS = host.callWS;
    let release!: () => void;
    const delayed = new Promise<void>((resolve) => {
      release = resolve;
    });
    host.callWS = async (message) => {
      if (message.type === "frontend/set_user_data") throw new Error("Offline");
      await delayed;
      return callWS(message);
    };
    host.report({}, { user: { id: "another-user" } });
    return release;
  });
  await expect(signals).toHaveAttribute("aria-expanded", "false");
  await signals.click();
  await expect(page.getByRole("complementary")).toBeVisible();
  await signals.click();
  await reply.evaluate((release) => release());
  await expect(signals).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("complementary")).toBeHidden();
  expect(await ha.calls()).toEqual([]);
});

for (const key of ["device_id", "entity_prefix"]) {
  test(`Signals preferences are separate for each HA user and ${key}`, async ({ page }) => {
    const visit = (sensor: string, userData: Record<string, unknown>) => {
      const states = { [`binary_sensor.${sensor}_occupancy`]: entityState("on") };
      return openDashboard(page, {
        config: { title: "Room", [key]: sensor },
        devices: { [sensor]: { name: proName } },
        entities: ownedBy(sensor, states),
        states,
        userData,
      });
    };
    const signals = page.getByRole("button", { name: "Signals", exact: true });
    const ha = await visit("office", {});
    await showSignals(page);
    const saved = await ha.userData();
    await visit("hall", saved);
    await expect(signals).toHaveAttribute("aria-expanded", "false");
    await visit("office", {});
    await expect(signals).toHaveAttribute("aria-expanded", "false");
    await visit("office", saved);
    await expect(signals).toHaveAttribute("aria-expanded", "true");
  });
}

test("Home Assistant pickers target the chosen sensor and zone", async ({ page }) => {
  await installDashboardPickers(page);
  const polygon = entityState("0:1000;1000:1000;0:3000");
  const ha = await openDashboard(page, {
    edit: true,
    states: { ...lite.clear, ...one.signals, [firstSlot]: polygon, [slot]: polygon },
    devices: {
      lite: { model: "Everything Presence Lite" },
      one: { model: "Everything Presence One" },
    },
    entities: {
      ...ownedBy("one", one.signals),
      ...ownedBy("lite", { ...lite.clear, [firstSlot]: polygon, [slot]: polygon }),
    },
  });
  await page
    .getByRole("combobox", { name: "Device" })
    .selectOption({ label: "Everything Presence Lite" });
  expect(await ha.config()).toEqual({ device_id: "lite" });
  await ha.setEditing(false);
  await expect(page.getByRole("heading")).toHaveText("Everything Presence Lite");
  const picker = await openZones(page);
  await picker.selectOption({ label: "Zone 2" });
  await editCoordinates(page);
  await change(page.getByRole("spinbutton", { name: "Vertex 2 X" }), "2");
  expect(await ha.calls()).toEqual([]);
  await page.getByRole("button", { name: "Apply" }).click();
  expect(await ha.calls()).toEqual([
    ["text", "set_value", { entity_id: slot, value: "0:1000;2000:1000;0:3000" }],
  ]);
});

test("only the dashboard edit dialog shows card settings", async ({ page }) => {
  const ha = await openDashboard(page, {
    config: { title: "Office", ...liteConfig },
    states: { ...lite.detected, [firstSlot]: entityState("0:1000;1000:1000;0:3000") },
  });
  const card = page.locator("everything-presence-card");
  const settings = page.getByLabel(/^(Title|Device)$/);
  await expect(settings).toHaveCount(0);
  await expect(card.getByRole("heading", { name: "Office" })).toBeVisible();
  await ha.setEditing(true);
  const dialog = page.getByRole("dialog", { name: "Edit card" });
  await expect(dialog.getByLabel("Title")).toHaveValue("Office");
  await expect(dialog.getByLabel("Device").locator("option:checked")).toHaveText(
    "Everything Presence Lite",
  );
  await expect(card.getByLabel(/^(Title|Device)$/)).toHaveCount(0);
  await change(dialog.getByLabel("Title"), "Studio");
  await ha.setEditing(false);
  await expect(dialog).toBeHidden();
  await expect(settings).toHaveCount(0);
  await expect(card.getByRole("heading", { name: "Studio" })).toBeVisible();
  await openZones(page);
  await card.getByRole("button", { name: "Edit zone", exact: true }).click();
  await expect(card.getByRole("button", { name: "Apply" })).toBeVisible();
  await expect(settings).toHaveCount(0);
  expect(await ha.calls()).toEqual([]);
});

test("the device menu follows Home Assistant names and preserves the chosen ID", async ({
  page,
}) => {
  const devices = {
    one: { name_by_user: "Kitchen", name: "EP1", model: "Everything Presence One" },
    lite: { name: "Study", model: "Everything Presence Lite" },
    pro: { name: "Hall", model: "Everything Presence Pro" },
    other: { name: "Smart plug", model: "Switch" },
    disabled: { name: "Old", model: "Everything Presence Pro", disabled_by: "user" },
  };
  const ha = await openDashboard(page, {
    states: {
      ...one.signals,
      ...lite.detected,
      "binary_sensor.hall_occupancy": entityState("on"),
      "binary_sensor._occupancy": entityState("on"),
    },
    entities: {
      ...ownedBy("lite", lite.detected),
      ...ownedBy("one", one.signals),
      "binary_sensor.hall_occupancy": { device_id: "other" },
    },
    devices,
    edit: true,
  });
  const editor = page.locator("everything-presence-card-editor");
  const device = editor.getByLabel("Device");
  const title = editor.getByLabel("Title");
  const setup = page.getByText("Edit this card to choose a device.");
  const icon = page.locator("everything-presence-card header svg");
  await expect(editor.locator("input, select, textarea")).toHaveCount(2);
  await expect(editor.getByLabel("Entity prefix")).toHaveCount(0);
  await expect(device.locator("option")).toHaveText([
    "Select a device",
    "Hall",
    "Kitchen",
    "Study",
  ]);
  await expect(setup).toBeVisible();
  await expect(icon).toBeVisible();
  await expect(page.getByRole("button", { name: "Signals", exact: true })).toHaveCount(0);
  await device.selectOption({ label: "Kitchen" });
  await expect(icon).toBeHidden();
  await expect(page.getByRole("heading")).toHaveText("Kitchen");
  await showSignals(page);
  await page.getByRole("button", { name: "Occupancy details" }).click();
  await expect(page.getByRole("button", { name: "PIR motion" })).toBeVisible();

  await device.selectOption({ label: "Study" });
  expect(await ha.config()).toEqual({ device_id: "lite" });
  await expect(page.getByRole("img")).toHaveAccessibleDescription(/Target 1: X -3\.429/);
  await ha.report(
    {},
    { devices: { ...devices, lite: { ...devices.lite, name_by_user: "Reading nook" } } },
  );
  await expect(device).toHaveValue("lite");
  await expect(page.getByRole("heading")).toHaveText("Reading nook");
  await change(title, " Office ");
  await expect(page.getByRole("heading")).toHaveText("Office");
  expect(await ha.config()).toEqual({ title: "Office", device_id: "lite" });
  await device.selectOption("");
  await expect(setup).toBeVisible();
  await expect(icon).toBeVisible();
  await expect(page.getByRole("img")).toHaveCount(0);
  expect(await ha.calls()).toEqual([]);
});

test("the editor waits for registry data and disambiguates identical names by room", async ({
  page,
}) => {
  const ha = await openDashboard(page, {
    states: { "binary_sensor.hall_occupancy": entityState("on") },
    edit: true,
  });
  const chooser = page.getByLabel("Device");
  await expect(page.getByText("No Everything Presence devices found.")).toBeVisible();
  await expect(chooser).toBeDisabled();
  const model = "Everything Presence Pro";
  const devices = {
    a: { model, area_id: "k" },
    b: { model, area_id: "h" },
  };
  await ha.report(lite.detected, {
    devices,
    entities: ownedBy("b", lite.detected),
    areas: { h: { name: "Hall" }, k: { name: "Kitchen" } },
  });
  await expect(chooser.locator("option")).toHaveText([
    "Select a device",
    "Everything Presence Pro · Hall",
    "Everything Presence Pro · Kitchen",
  ]);
  await chooser.selectOption({ label: "Everything Presence Pro · Hall" });
  await expect(page.locator("[data-xy-target]")).toBeVisible();
  await ha.report({}, { devices: { a: devices.a } });
  await expect(page.locator("[data-xy-target]")).toHaveCount(0);
  await expect(page.getByText(/No matching sensor found/)).toBeVisible();
  await expect(chooser.locator("option:checked")).toHaveText("Unavailable device");
  expect(await ha.config()).toEqual({ device_id: "b" });
  expect(await ha.calls()).toEqual([]);
});

test("a renamed reading still belongs to its device and a reassigned zone cannot be written", async ({
  page,
}) => {
  const x = "sensor.window_position";
  const y = "sensor.room_target_1_y";
  const active = "binary_sensor.room_target_1_active";
  const polygon = "text.room_polygon_zone_1";
  const states = {
    [x]: { state: "1000", attributes: { unit_of_measurement: "mm" } },
    [y]: { state: "2500", attributes: { unit_of_measurement: "mm" } },
    [active]: entityState("on"),
    [polygon]: entityState("0:1000;1000:1000;0:3000"),
    "binary_sensor.room_zone_1_occupancy": entityState("off"),
    "binary_sensor.room_exclusion_zone_2_occupancy": entityState("on"),
    "binary_sensor.room_entry_zone_3_presence": entityState("on"),
    "binary_sensor.corner": entityState("on"),
  };
  const entities = {
    ...ownedBy("chosen", states),
    [x]: { device_id: "chosen", name: "Target 1 X" },
    "binary_sensor.corner": { device_id: "chosen", name: "Zone 4 Presence" },
    "binary_sensor.room_zone_2_presence": { device_id: "other" },
    "sensor.room_target_1_x": { device_id: "other" },
    "switch.room_polygon_mode": { device_id: "other" },
  };
  const ha = await openDashboard(page, {
    config: { device_id: "chosen" },
    devices: {
      chosen: { model: "Everything Presence Pro" },
      other: { model: "Everything Presence Lite" },
    },
    entities,
    states: {
      ...states,
      "binary_sensor.room_zone_2_presence": entityState("on"),
      "sensor.room_target_1_x": { state: "999", attributes: { unit_of_measurement: "mm" } },
      "switch.room_polygon_mode": entityState("off"),
    },
  });
  await expect(page.getByRole("img")).toHaveAccessibleDescription("Target 1: X 1, Y 2.5 m");
  await showSignals(page);
  await expect(page.getByRole("button", { name: "Overall occupancy" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Zone [1-4]$/ })).toHaveCount(2);
  await page.getByRole("button", { name: "Zone 4", exact: true }).click();
  expect(await ha.moreInfo()).toBe("binary_sensor.corner");
  await expect(
    page.getByRole("button", { name: "Zone 1", exact: true }),
  ).toHaveAccessibleDescription("Clear");
  await openZones(page);
  await editCoordinates(page);
  await change(page.getByRole("spinbutton", { name: "Vertex 2 X" }), "2");
  const apply = page.getByRole("button", { name: "Apply" });
  await expect(apply).toBeEnabled();
  await expect(page.getByRole("button", { name: "Enable polygon mode" })).toHaveCount(0);
  await ha.report({}, { entities: { ...entities, [polygon]: { device_id: "other" } } });
  await expect(apply).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText("missing");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Reload" }).click();
  await expect(page.getByRole("combobox", { name: "Zone" })).toHaveCount(0);
  expect(await ha.calls()).toEqual([]);
});

test("a late coordinate takes precedence over a renamed sensor and zone names stay live", async ({
  page,
}) => {
  const fallback = "sensor.window_position";
  const x = "sensor.room_target_1_x";
  const y = "sensor.room_target_1_y";
  const zone = "text.room_polygon_zone_1";
  const metres = (value: string) => ({ state: value, attributes: { unit_of_measurement: "m" } });
  const polygon = (friendly_name: string) => ({
    state: "0:1000;1000:1000;0:3000",
    attributes: { friendly_name },
  });
  const ha = await openDashboard(page, {
    config: { device_id: "room" },
    entities: {
      [x]: { device_id: "room" },
      [y]: { device_id: "room" },
      [zone]: { device_id: "room" },
      [fallback]: { device_id: "room", name: "Target 1 X" },
    },
    states: { [fallback]: metres("1"), [y]: metres("2"), [zone]: polygon("Desk") },
  });
  const radar = page.getByRole("img");
  await expect(radar).toHaveAccessibleDescription("Target 1: X 1, Y 2 m");
  await expect(radar.getByText("Desk", { exact: true })).toBeVisible();
  await ha.report({ [x]: metres("3") });
  await expect(radar).toHaveAccessibleDescription("Target 1: X 3, Y 2 m");
  await ha.report({ [fallback]: metres("4"), [zone]: polygon("Table") });
  await expect(radar.getByText("Table", { exact: true })).toBeVisible();
  await expect(radar).toHaveAccessibleDescription("Target 1: X 3, Y 2 m");
  await showSignals(page);
  await page.getByRole("button", { name: "Target 1" }).click();
  expect(await ha.moreInfo()).toBe(x);
});

test("a saved device picks up late readings and follows renamed zone entities", async ({
  page,
}) => {
  const previous = "text.polygon_zone_1";
  const renamed = "text.study_polygon_zone_1";
  const polygon = entityState("0:1000;1000:1000;0:3000");
  const ha = await openDashboard(page, {
    config: { device_id: "study" },
    devices: { study: { name: "Study", model: "Everything Presence Lite" } },
    entities: { [previous]: { device_id: "study" } },
    states: {},
  });
  await expect(page.getByText(/No matching sensor found/)).toBeVisible();
  await ha.report({ [previous]: polygon });
  await expect(page.getByRole("img")).toBeVisible();
  await expect(page.getByRole("complementary")).toBeHidden();
  await expect(page.getByRole("button", { name: "Signals", exact: true })).toHaveCount(0);
  const picker = await openZones(page);
  const options = picker.locator("option");
  await expect(options).toHaveText(["Zone 1"]);
  await ha.report({ [renamed]: polygon }, { entities: { [renamed]: { device_id: "study" } } });
  await expect(options).toHaveText(["Zone 1"]);
  await editCoordinates(page);
  await expect(page.getByText(renamed, { exact: true })).toBeVisible();
  await change(page.getByRole("spinbutton", { name: "Vertex 2 X" }), "2");
  await page.getByRole("button", { name: "Apply" }).click();
  expect(await ha.calls()).toEqual([
    ["text", "set_value", { entity_id: renamed, value: "0:1000;2000:1000;0:3000" }],
  ]);
});

test("late zones stay ordered without moving the active draft to another entity", async ({
  page,
}) => {
  const start = entityState("0:1000;1000:1000;0:3000");
  const ha = await openDashboard(page, {
    config: { device_id: "study" },
    entities: ownedBy("study", { [firstSlot]: start, [slot]: start }),
    states: { [slot]: start },
  });
  const picker = await openZones(page);
  await editCoordinates(page);
  await change(page.getByRole("spinbutton", { name: "Vertex 2 X" }), "2");
  await ha.report({ [firstSlot]: start });
  await expect(picker.locator("option")).toHaveText(["Zone 1", "Zone 2 •"]);
  await expect(picker.locator("option:checked")).toHaveText("Zone 2 •");
  await page.getByRole("button", { name: "Apply" }).click();
  const value = "0:1000;2000:1000;0:3000";
  expect(await ha.calls()).toEqual([["text", "set_value", { entity_id: slot, value }]]);
  await ha.report({ [slot]: entityState(value) });
  await expect(picker.locator("option:checked")).toHaveText("Zone 2");
  await expect(page.getByRole("status")).toHaveText("Applied");
});

test("pick a zone on the radar before editing its coordinates", async ({ page, hasTouch }) => {
  const ha = await openDashboard(page, {
    edit: true,
    states: {
      ...lite.detected,
      [firstSlot]: entityState("-3500:1000;-500:1000;-500:3000;-3500:3000"),
      [slot]: entityState("500:1000;3500:1000;3500:3000;500:3000"),
    },
  });
  await page.getByLabel("Device").selectOption({ label: "Everything Presence Lite" });
  expect(await ha.config()).toEqual(liteConfig);

  const selected = page.getByRole("combobox", { name: "Zone" }).locator("option:checked");
  await expect(page.getByRole("combobox", { name: "Zone" })).toBeHidden();
  const overlay = page.locator('[data-zone-index="1"] polygon');
  if (hasTouch) await overlay.tap();
  else await overlay.click();
  await expect(selected).toHaveText("Zone 2");
  await expect(page.locator("[data-vertex]:visible")).toHaveCount(0);
  await expect(page.getByRole("spinbutton")).toBeHidden();

  await page.getByRole("button", { name: "Edit zone", exact: true }).click();
  await expect(page.locator("[data-vertex]").first()).toBeVisible();
  await expect(page.getByText(slot, { exact: true })).toBeVisible();
  await expect(page.getByRole("spinbutton")).toBeHidden();
  await page.getByRole("button", { name: "Coordinates" }).click();
  await change(page.getByRole("spinbutton", { name: "Vertex 2 X" }), "4");
  await expect(selected).toHaveText("Zone 2 •");
  expect(await ha.calls()).toEqual([]);
  await page.getByRole("button", { name: "Apply" }).click();
  expect(await ha.calls()).toEqual([
    ["text", "set_value", { entity_id: slot, value: "500:1000;4000:1000;3500:3000;500:3000" }],
  ]);
});

test("only the chosen sensor's zones can be edited when two names share a prefix", async ({
  page,
}) => {
  const officeZone = "text.office_tracking_polygon_zone_1";
  const deskZone = "text.office_desk_polygon_zone_2";
  const ha = await openDashboard(page, {
    config: { entity_prefix: "office_desk" },
    edit: true,
    states: {},
  });
  const device = page.getByLabel("Device");
  // Legacy YAML configurations still work before any states have arrived.
  await expect(page.getByText(/No matching sensor found/)).toBeVisible();
  await ha.report({
    "binary_sensor.office_occupancy": entityState("on"),
    "binary_sensor.office_desk_occupancy": entityState("off"),
    [officeZone]: entityState("0:1000;1000:1000;0:3000"),
    [deskZone]: entityState("0:1000;3000:1000;0:3000"),
  });
  const picker = await openZones(page);
  await expect(picker.locator("option")).toHaveText(["Zone 2"]);
  await device.selectOption({ label: "Office" });
  await expect(picker).toBeHidden();
  await openZones(page);
  await expect(picker.locator("option")).toHaveText(["Zone 1"]);
  expect(await ha.calls()).toEqual([]);
  await editCoordinates(page);
  await change(page.getByRole("spinbutton", { name: "Vertex 2 X" }), "2");
  await page.getByRole("button", { name: "Apply" }).click();
  expect(await ha.calls()).toEqual([
    ["text", "set_value", { entity_id: officeZone, value: "0:1000;2000:1000;0:3000" }],
  ]);
  await ha.report({ [deskZone]: entityState("0:1000;2000:1000;0:3000") });
  await expect(page.getByText("Applying…")).toBeVisible();
  await ha.report({ [officeZone]: entityState("0:1000;2000:1000;0:3000") });
  await expect(page.getByRole("status")).toHaveText("Applied");
});

test("Pro zone readings follow their own sensors even with target tracking disabled", async ({
  page,
}) => {
  const ha = await openPro(page, {
    target_tracking_detail: "None",
    zone_1_presence: "off",
    zone_2_presence: "on",
    zone_3_presence: "unknown",
    zone_4_presence: "unavailable",
  });
  const panel = await showSignals(page);
  const zones = panel.getByRole("button", { name: /^Zone [1-4]$/ });
  await expect(zones).toHaveCount(4);
  for (const [index, status] of ["Clear", "Detected", "Unknown", "Unavailable"].entries()) {
    await expect(zones.nth(index)).toHaveAccessibleName(`Zone ${index + 1}`);
    await expect(zones.nth(index)).toHaveAccessibleDescription(status);
  }
  await ha.report(proStates({ zone_2_presence: "off", zone_4_presence: "on" }));
  await expect(zones.nth(1)).toHaveAccessibleDescription("Clear");
  await expect(zones.nth(3)).toHaveAccessibleDescription("Detected");
  await zones.nth(3).click();
  expect(await ha.moreInfo()).toBe("binary_sensor.everything_presence_pro_zone_4_presence");
  expect(await ha.calls()).toEqual([]);
});

test("Pro entry zones can be edited independently of detection and exclusion zones", async ({
  page,
}) => {
  const door = "1000:4000;2200:4000;2200:5000;1000:5000";
  const ha = await openPro(page, {
    polygon_zone_1: "0:0;2000:2000;0:2000",
    polygon_exclusion_1: "-1000:0;-2000:1000;-2000:0",
    polygon_entry_1: "unknown",
    polygon_entry_2: door,
    entry_2_presence: "on",
    zone_1_presence: "off",
    target_tracking_detail: "None",
  });
  const map = page.getByRole("img");
  await expect(map).toHaveAccessibleDescription("Entry 2 occupied");
  const signals = await showSignals(page);
  const entry = signals.getByRole("button", { name: "Entry 2" });
  await expect(entry).toHaveAccessibleDescription("Detected");
  await entry.click();
  expect(await ha.moreInfo()).toBe("binary_sensor.everything_presence_pro_entry_2_presence");
  const picker = await openZones(page);
  await expect(signals).toBeHidden();
  await expect(picker.locator("option")).toHaveText([
    "Zone 1",
    "Exclusion Zone 1",
    "Entry 1",
    "Entry 2",
  ]);
  await picker.selectOption({ label: "Entry 2" });
  await editCoordinates(page);
  await change(page.getByRole("spinbutton", { name: "Vertex 1 X" }), "0.9");
  await ha.report(proStates({ zone_1_presence: "on", entry_2_presence: "off" }));
  await expect(map).toHaveAccessibleDescription("Zone 1 occupied");
  await expect(page.locator("[data-occupied] .zone-name")).toHaveText("Zone 1");
  await ha.report(proStates({ zone_1_presence: "unavailable" }));
  await expect(page.locator("[data-occupied]")).toHaveCount(0);
  expect(await ha.calls()).toEqual([]);
  await page.getByRole("button", { name: "Apply" }).click();
  const value = "900:4000;2200:4000;2200:5000;1000:5000";
  expect(await ha.calls()).toEqual([
    ["text", "set_value", { entity_id: "text.everything_presence_pro_polygon_entry_2", value }],
  ]);
  await ha.report(proStates({ polygon_entry_2: value }));
  await expect(page.getByRole("status")).toHaveText("Applied");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(entry).toHaveAccessibleDescription("Clear");
});

test("assumed presence reports the device hold under Occupancy without inventing a target", async ({
  page,
}) => {
  const ha = await openPro(page, {
    occupancy: "on",
    assumed_present: "on",
    assumed_present_remaining: "3725",
    target_1_active: "off",
  });
  const signals = await showSignals(page);
  const assumed = signals.getByRole("button", { name: "Assumed presence" });
  await expect(assumed).toBeHidden();
  await page.getByRole("button", { name: "Occupancy details" }).click();
  await expect(assumed).toContainText("1:02:05 remaining");
  await expect(page.locator("[data-xy-target]")).toHaveCount(0);
  await assumed.focus();
  await ha.report(proStates({ assumed_present_remaining: "125" }));
  await expect(assumed).toBeFocused();
  await expect(assumed).toContainText("2:05 remaining");
  await assumed.click();
  expect(await ha.moreInfo()).toBe("binary_sensor.everything_presence_pro_assumed_present");
  await ha.report(proStates({ assumed_present_remaining: "unknown" }));
  await expect(assumed).not.toContainText("remaining");
  await ha.report(proStates({ assumed_present: "off", assumed_present_remaining: "12" }));
  await expect(assumed).toHaveAccessibleDescription("Clear");
  await expect(assumed).not.toContainText("remaining");
  expect(await ha.calls()).toEqual([]);
});

test("a Lite prefix keeps sparse zone occupancy separate from overall occupancy", async ({
  page,
}) => {
  const ha = await openDashboard(page, {
    edit: true,
    config: liteConfig,
    states: {
      "binary_sensor.everything_presence_lite_zone_3_occupancy": entityState("on"),
      "binary_sensor.everything_presence_lite_zone_1_occupancy": entityState("off"),
      "binary_sensor.everything_presence_lite_exclusion_zone_2_occupancy": entityState("on"),
      "text.everything_presence_lite_polygon_zone_4": entityState("unknown"),
    },
  });
  await expect(page.getByLabel("Device").locator("option")).toHaveText([
    "Select a device",
    "Everything Presence Lite",
  ]);
  const panel = await showSignals(page);
  await expect(panel.getByRole("button")).toHaveCount(2);
  await expect(panel.getByRole("button", { name: "Zone 3" })).toHaveAccessibleDescription(
    "Detected",
  );
  await ha.report({ "binary_sensor.everything_presence_lite_occupancy": entityState("off") });
  await expect(
    panel.getByRole("button", { name: "Overall occupancy" }),
  ).toHaveAccessibleDescription("Clear");
  await panel.getByRole("button", { name: "Zone 1" }).click();
  expect(await ha.moreInfo()).toBe("binary_sensor.everything_presence_lite_zone_1_occupancy");
  expect(await ha.calls()).toEqual([]);
});

test("Pro zones and targets stay visible while occupancy sensors expand and update", async ({
  page,
}) => {
  const ha = await openPro(page, {
    occupancy: "on",
    mmwave_presence: "on",
    static_presence: "off",
    tracking_presence: "on",
    motion: "off",
    zone_1_presence: "on",
    zone_2_presence: "off",
    zone_3_presence: "off",
    zone_4_presence: "off",
    target_1_active: "on",
    target_1_x: "-1234",
    target_1_y: "2405",
    target_2_active: "off",
    target_3_active: "unavailable",
  });
  const signals = await showSignals(page);
  const details = signals.getByRole("button", { name: "Occupancy details" });
  const mmWave = signals.getByRole("button", { name: "mmWave presence" });
  await expect(details).toHaveAttribute("aria-expanded", "false");
  await expect(mmWave).toBeHidden();
  for (const name of [
    "Overall occupancy",
    "Zone 1",
    "Zone 2",
    "Zone 3",
    "Zone 4",
    "Target 1",
    "Target 2",
    "Target 3",
  ]) {
    await expect(signals.getByRole("button", { name, exact: true })).toBeInViewport();
  }
  const radar = await page.getByRole("img").boundingBox();
  const panel = await signals.boundingBox();
  if (!radar || !panel) throw new Error("Expected the radar and signals together");
  expect(panel.y).toBeGreaterThanOrEqual(radar.y + radar.height);
  expect(panel.x).toBeLessThan(radar.x + radar.width);
  expect(panel.x + panel.width).toBeGreaterThan(radar.x);
  expect(await signals.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true);
  const target = signals.getByRole("button", { name: "Target 1" });
  await target.focus();
  await ha.report(proStates({ target_1_x: "-1300", target_1_y: "2600" }));
  await expect(target).toBeFocused();
  await expect(target).toHaveAccessibleDescription("Detected · X -1.3, Y 2.6 m");
  await ha.report(proStates({ target_1_active: "off" }));
  await expect(target).toHaveAccessibleDescription("Clear");
  expect(await page.getByRole("img").boundingBox()).toEqual(radar);
  await details.click();
  for (const name of ["mmWave presence", "PIR motion", "Static presence", "Tracking presence"]) {
    await expect(signals.getByRole("button", { name })).toBeInViewport();
  }
  await mmWave.focus();
  await ha.report(proStates({ mmwave_presence: "off", zone_2_presence: "on" }));
  await expect(mmWave).toBeFocused();
  await expect(mmWave).toHaveAccessibleDescription("Clear");
  await expect(signals.getByRole("button", { name: "Zone 2" })).toHaveAccessibleDescription(
    "Detected",
  );
  await expect(target).toBeInViewport();
  await signals.getByRole("button", { name: "Static presence" }).click();
  expect(await ha.moreInfo()).toBe("binary_sensor.everything_presence_pro_static_presence");
  await details.click();
  await expect(mmWave).toBeHidden();
  await expect(signals.getByRole("button", { name: "Zone 4" })).toBeInViewport();
  expect(await ha.calls()).toEqual([]);
});

test("target details follow live measurements, sensor units and reporting mode", async ({
  page,
}) => {
  const ha = await openPro(page, {
    target_tracking_detail: "Above + Speed and Resolution",
    target_1_active: "on",
    target_1_x: "-1000",
    target_1_y: "2100",
    target_1_distance: "2326",
    target_1_angle: "-25",
    target_1_speed: "0",
    target_3_active: "on",
    target_3_x: "1000",
    target_3_y: "3500",
    target_3_speed: "-0.28",
  });
  const first = page.getByRole("button", { name: "Target 1 details" });
  const third = page.getByRole("button", { name: "Target 3 details" });
  const speed = page.getByRole("button", { name: "Target 1 speed" });
  const distance = page.getByRole("button", { name: "Target 1 distance" });
  const angle = page.getByRole("button", { name: "Target 1 angle" });
  await showSignals(page);
  await expect(first).toHaveAttribute("aria-expanded", "false");
  await expect(speed).toBeHidden();
  await first.press("Enter");
  await expect(distance).toHaveAccessibleDescription("2.326 m");
  await expect(angle).toHaveAccessibleDescription("-25°");
  await expect(speed).toHaveAccessibleDescription("0 m/s");
  await expect(third).toHaveAttribute("aria-expanded", "false");
  await third.click();
  await expect(page.getByRole("button", { name: "Target 3 speed" })).toContainText("-0.28 m/s");
  await speed.focus();
  await ha.report({
    "sensor.everything_presence_pro_target_1_speed": {
      state: "1.5",
      attributes: { unit_of_measurement: "mph" },
    },
    "sensor.everything_presence_pro_target_1_distance": {
      state: "100",
      attributes: { unit_of_measurement: "in" },
    },
  });
  await expect(speed).toBeFocused();
  await expect(speed).toHaveAccessibleDescription("1.5 mph");
  await expect(distance).toContainText("2.54 m");
  await speed.click();
  expect(await ha.moreInfo()).toBe("sensor.everything_presence_pro_target_1_speed");
  await ha.report(proStates({ target_tracking_detail: "Above + Distance and Angle" }));
  await expect(speed).toBeHidden();
  await expect(angle).toBeVisible();
  await expect(third).toBeHidden();
  await ha.report(proStates({ target_1_angle: "unknown" }));
  await expect(angle).toBeHidden();
  await expect(distance).toBeVisible();
  await ha.report(proStates({ target_1_active: "off" }));
  await expect(first).toBeHidden();
  await expect(distance).toBeHidden();
  await ha.report(proStates({ target_tracking_detail: "Targets Position" }));
  await expect(page.getByText("X -1, Y 2.1 m", { exact: true })).toBeVisible();
  await expect(first).toBeHidden();
  expect(await ha.calls()).toEqual([]);
});

test("Pro positions follow the reporting mode and keep their slot numbers", async ({ page }) => {
  const ha = await openPro(page, {
    target_tracking_detail: "Targets Position",
    tracking_presence: "on",
    target_1_active: "off",
    target_1_x: "-1100",
    target_1_y: "2000",
    target_2_active: "off",
    target_2_x: "0",
    target_2_y: "3500",
    target_3_active: "off",
    target_3_x: "1200",
    target_3_y: "2100",
  });
  const dots = page.locator("[data-xy-target] text");
  const summary = page.getByRole("banner");
  await expect(dots).toHaveText(["1", "2", "3"]);
  await expect(summary).toContainText("3 targets");
  const panel = await showSignals(page);
  await expect(panel.getByRole("button", { name: /^Target [123]/ })).toHaveCount(3);
  await expect(panel.getByText("X 0, Y 3.5 m")).toBeVisible();
  await expect(panel.getByText("Clear")).toHaveCount(0);

  await ha.report(proStates({ target_tracking_detail: "Above + Zone count", target_2_y: "0" }));
  await expect(dots).toHaveText(["1", "3"]);
  await expect(summary).toContainText("2 targets");
  await expect(panel.getByRole("button", { name: "Target 2" })).toContainText("Clear");

  // With flag reporting enabled, an explicit off wins over the previous coordinates.
  await ha.report(
    proStates({ target_tracking_detail: "Above + Targets active", target_3_active: "on" }),
  );
  await expect(dots).toHaveText(["3"]);
  await ha.report(proStates({ target_tracking_detail: "None" }));
  await expect(dots).toHaveCount(0);
  await expect(panel.getByText("Disabled")).toBeVisible();
  await panel.getByRole("button", { name: "Target tracking" }).click();
  expect(await ha.moreInfo()).toBe("select.everything_presence_pro_target_tracking_detail");
  expect(await ha.calls()).toEqual([]);
});

test("Pro targets work without active flags and clear on missing or empty positions", async ({
  page,
}) => {
  const ha = await openPro(page, {
    target_1_x: "0",
    target_1_y: "1100",
    target_2_active: "unavailable",
    target_2_x: "1200",
    target_2_y: "2200",
    target_3_x: "0",
    target_3_y: "0",
  });
  const dots = page.locator("[data-xy-target] text");
  await expect(dots).toHaveText(["1", "2"]);
  const panel = await showSignals(page);
  await expect(panel.getByRole("button", { name: /^Target [123]/ })).toHaveCount(3);
  await panel.getByRole("button", { name: "Target 1" }).click();
  expect(await ha.moreInfo()).toBe("sensor.everything_presence_pro_target_1_x");
  await ha.report(proStates({ target_1_y: "unknown", target_2_x: "unavailable" }));
  await expect(dots).toHaveCount(0);
  await expect(panel.getByText("Unavailable")).toHaveCount(2);
  await ha.report(proStates({ target_3_x: "-1000", target_3_y: "1800" }));
  await expect(dots).toHaveText(["3"]);
  expect(await ha.calls()).toEqual([]);
});

test("Home Assistant distance conversions keep the same Pro target on the radar", async ({
  page,
}) => {
  const ha = await openPro(page, {
    target_tracking_detail: "Above + Speed and Resolution",
    target_1_active: "on",
    target_1_x: "-508",
    target_1_y: "2540",
  });
  const target = page.locator("[data-xy-target]");
  const before = await target.boundingBox();
  await ha.report({
    "sensor.everything_presence_pro_target_1_x": {
      state: "-20",
      attributes: { unit_of_measurement: "in" },
    },
    "sensor.everything_presence_pro_target_1_y": {
      state: "100",
      attributes: { unit_of_measurement: "in" },
    },
  });
  await expect(target).toBeVisible();
  expect(await target.boundingBox()).toEqual(before);
  await expect(page.getByRole("img")).toHaveAccessibleDescription("Target 1: X -0.508, Y 2.54 m");
  await ha.report({
    "sensor.everything_presence_pro_target_1_y": {
      state: "10",
      attributes: { unit_of_measurement: "ft" },
    },
  });
  await expect(page.getByRole("img")).toHaveAccessibleDescription("Target 1: X -0.508, Y 3.048 m");
  await ha.report(proStates({ target_1_active: "off" }));
  await expect(target).toHaveCount(0);
  expect(await ha.calls()).toEqual([]);
});

test("a focused zone picker keeps receiving Pro target updates", async ({ page }) => {
  await installDashboardPickers(page);
  const ha = await openPro(page, {
    target_1_active: "off",
    target_1_x: "0",
    target_1_y: "0",
    polygon_zone_1: "unknown",
  });
  const picker = await openZones(page);
  await picker.focus();
  await ha.report(proStates({ target_1_active: "on", target_1_y: "2500" }));
  await expect(page.locator("[data-xy-target] text")).toHaveText("1");
  await expect(picker).toBeFocused();
  await ha.report(proStates({ target_1_active: "off" }));
  await expect(page.locator("[data-xy-target]")).toHaveCount(0);
  await expect(picker).toBeFocused();
  expect(await ha.calls()).toEqual([]);
});

test("the Pro rescales the radar from the configured tracking range", async ({ page }) => {
  const ha = await openPro(page, {
    tracking_detection_range: "600",
    tracking_sensor_angle: "0",
    static_presence_max_range: "20",
    static_presence_trigger_range: "18",
    occupancy: "on",
    target_1_active: "on",
    target_1_x: "0",
    target_1_y: "2000",
    target_1_distance: "2000",
    polygon_zone_1: "unknown",
  });
  const radar = page.getByRole("img");
  const coverage = radar.locator("[data-coverage]");
  const target = radar.locator("[data-xy-target]");
  await expect(radar.getByText("6 m · 120°")).toBeVisible();
  const height = await coverage.evaluate((el) => el.getBoundingClientRect().height);
  const top = await target.evaluate((el) => el.getBoundingClientRect().top);

  await ha.report(proStates({ tracking_detection_range: "425" }));
  await expect(radar.getByText("4.25 m · 120°")).toBeVisible();
  await expect(radar).toHaveAccessibleDescription("Target 1: X 0, Y 2 m");
  expect(await coverage.evaluate((el) => el.getBoundingClientRect().height)).toBeLessThan(height);
  expect(await target.evaluate((el) => el.getBoundingClientRect().top)).toBeLessThan(top);

  await ha.report(proStates({ target_1_distance: "3000", target_1_y: "3000" }));
  await expect(radar).toHaveAccessibleDescription("Target 1: X 0, Y 3 m");
  await expect(radar.getByText("4.25 m · 120°")).toBeVisible();
  await ha.report(proStates({ tracking_detection_range: "unavailable" }));
  await expect(radar.getByText("≤6 m · 120°")).toBeVisible();
  await ha.report(proStates({ tracking_detection_range: "0" }));
  await expect(radar.getByText("0 m · 120°")).toBeVisible();
  await expect(coverage).toHaveCount(0);
  expect(await ha.calls()).toEqual([]);
});

test("a read-only max distance supplies the range until the setting is available", async ({
  page,
}) => {
  const setting = "number.everything_presence_lite_max_distance";
  const sensor = "sensor.everything_presence_lite_max_distance";
  const attributes = { max: 600, unit_of_measurement: "cm" };
  const ha = await openDashboard(page, {
    config: liteConfig,
    states: {
      ...lite.clear,
      [setting]: { state: "unknown", attributes },
      [sensor]: { state: "3500", attributes: { unit_of_measurement: "mm" } },
    },
  });
  const radar = page.getByRole("img");
  await expect(radar.getByText("3.5 m · 120°")).toBeVisible();
  await ha.report({ [setting]: { state: "450", attributes } });
  await expect(radar.getByText("4.5 m · 120°")).toBeVisible();
  expect(await ha.calls()).toEqual([]);
});

test("a shorter device range keeps saved zones visible and editable", async ({ page }) => {
  const range = "number.everything_presence_lite_max_distance";
  const ha = await openDashboard(page, {
    config: liteConfig,
    states: {
      ...lite.clear,
      [range]: { state: "6", attributes: { unit_of_measurement: "m" } },
      [firstSlot]: { state: "-3000:1000;1000:1000;0:4000", attributes: { friendly_name: "Sofa" } },
      [slot]: {
        state: "unknown",
        attributes: { friendly_name: "Everything Presence Lite Polygon Zone 2" },
      },
    },
  });
  const radar = page.getByRole("img");
  const picker = await openZones(page);
  await expect(picker.locator("option")).toHaveText(["Sofa", "Zone 2"]);
  await ha.report({ [range]: { state: "200", attributes: { unit_of_measurement: "cm" } } });
  await expect(radar.getByText("2 m", { exact: true })).toBeVisible();
  await expect(radar.getByText("Sofa", { exact: true })).toBeVisible();
  await editCoordinates(page);
  const y = page.getByRole("spinbutton", { name: "Vertex 3 Y" });
  await expect(y).toHaveValue("4");
  await change(y, "3.5");
  await expect(page.getByRole("button", { name: "Apply" })).toBeEnabled();
  expect(await ha.calls()).toEqual([]);
});

test("a single tap applies typed values and conflicting readback preserves the draft", async ({
  page,
  hasTouch,
}) => {
  const ha = await openDashboard(page, {
    config: liteConfig,
    states: { ...lite.detected, [slot]: entityState("0:1000;1000:1000;0:3000") },
  });
  const press = (field: Locator) => (hasTouch ? field.tap() : field.click());
  await openZones(page);
  await editCoordinates(page);
  const x = page.getByRole("spinbutton", { name: "Vertex 2 X" });
  const y = page.getByRole("spinbutton", { name: "Vertex 2 Y" });
  const apply = page.getByRole("button", { name: "Apply" });
  await x.fill("2");
  await press(y);
  await expect(y).toBeFocused();
  await y.fill("");
  await expect(apply).toBeDisabled();
  await y.fill("1.5");
  await press(apply);
  expect(await ha.calls()).toEqual([
    ["text", "set_value", { entity_id: slot, value: "0:1000;2000:1500;0:3000" }],
  ]);
  await ha.report({ [slot]: entityState("0:1000;4000:1000;0:3000") });
  await expect(page.getByRole("alert")).toContainText("changed while you were editing");
  await expect(apply).toHaveText("Apply");
  await expect(apply).toBeDisabled();
  await expect(y).toHaveValue("1.5");
  await page.getByRole("button", { name: "Export points", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Points (metres)" })).toHaveValue(/1\.5/);
});

test("a write is confirmed while another zone has unsaved edits", async ({ page }) => {
  const ha = await openDashboard(page, {
    config: liteConfig,
    states: {
      ...lite.clear,
      [firstSlot]: entityState("0:1000;1000:1000;0:3000"),
      [slot]: entityState("0:1000;1000:1000;0:3000"),
    },
  });
  const zones = await openZones(page);
  const x = page.getByRole("spinbutton", { name: "Vertex 2 X" });
  const write = page.getByRole("button", { name: "Apply" });
  await editCoordinates(page);
  await change(x, "2.5");
  await write.click();
  const value = "0:1000;2500:1000;0:3000";
  await zones.selectOption({ label: "Zone 2" });
  await editCoordinates(page);
  await change(x, "4");
  await ha.report({ [firstSlot]: entityState(value) });
  await expect(zones.locator("option")).toHaveText(["Zone 1", "Zone 2 •"]);
  await expect(x).toHaveValue("4");
  await expect(write).toBeEnabled();
  await zones.selectOption({ label: "Zone 1" });
  await editCoordinates(page);
  await expect(x).toHaveValue("2.5");
  await expect(write).toBeDisabled();
  expect(await ha.calls()).toEqual([["text", "set_value", { entity_id: firstSlot, value }]]);
});

test("legacy mappings are ignored and a matching slot is discovered when it appears", async ({
  page,
}) => {
  const other = "text.office_polygon_zone_1";
  const dashboard = {
    type: "custom:everything-presence-card",
    grid_options: { columns: 12, rows: "auto" },
  };
  const config = {
    ...dashboard,
    ...liteConfig,
    targets: [],
    zones: [{ name: "Desk", entity: other }],
  };
  const ha = await openDashboard(page, {
    config,
    edit: true,
    states: { ...lite.detected, [other]: entityState("0:1000;3000:1000;0:3000") },
  });
  await expect(page.locator("[data-xy-target]")).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit zones" })).toHaveCount(0);
  await change(page.getByLabel("Title"), "Living room");
  expect(await ha.config()).toEqual({ ...dashboard, ...liteConfig, title: "Living room" });
  await ha.report({ [slot]: entityState("0:1000;1000:1000;0:3000") });
  const zones = await openZones(page);
  await expect(zones.locator("option")).toHaveText(["Zone 2"]);
  await editCoordinates(page);
  const x = page.getByRole("spinbutton", { name: "Vertex 2 X" });
  await expect(x).toHaveValue("1");
  await change(x, "2");
  await page.getByRole("button", { name: "Apply" }).click();
  expect(await ha.calls()).toEqual([
    ["text", "set_value", { entity_id: slot, value: "0:1000;2000:1000;0:3000" }],
  ]);
});

test("draw a polygon in an empty slot and wait for the device to confirm the write", async ({
  page,
  hasTouch,
}) => {
  const ha = await openDashboard(page, {
    config: liteConfig,
    states: {
      ...lite.clear,
      "number.everything_presence_lite_max_distance": {
        state: "600",
        attributes: { unit_of_measurement: "cm" },
      },
      [mode]: entityState("off"),
      [firstSlot]: entityState("unavailable"),
      [slot]: entityState("unknown"),
    },
  });
  const write = page.getByRole("button", { name: /^Apply/ });
  const zones = await openZones(page);
  const selected = zones.locator("option:checked");
  await zones.selectOption({ label: "Zone 2" });
  await page.getByRole("button", { name: "Draw zone" }).click();
  await expect(page.getByText(slot, { exact: true })).toBeVisible();
  const radar = page.getByRole("img");
  const box = await radar.boundingBox();
  if (!box) throw new Error("Expected a drawable radar map");
  for (const [x, y] of [
    [0.21, 0.63],
    [0.79, 0.63],
    [0.5, 0.12],
  ] as const) {
    const position = { x: box.width * x, y: box.height * y };
    if (hasTouch) await radar.tap({ position });
    else await radar.click({ position });
  }
  await page.getByRole("button", { name: "Finish drawing" }).click();
  await page.getByRole("button", { name: "Coordinates" }).click();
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
  const enableMode = page.getByRole("button", { name: "Enable polygon mode" });
  await expect(enableMode).toBeVisible();
  expect(await ha.calls()).toEqual([]);

  await enableMode.click();
  const enable = ["switch", "turn_on", { entity_id: mode }];
  expect(await ha.calls()).toEqual([enable]);
  await expect(write).toBeDisabled();
  await ha.report({ [mode]: entityState("on") });
  await write.click();
  const value = "-4000:2000;4000:2000;0:6000";
  expect(await ha.calls()).toEqual([enable, ["text", "set_value", { entity_id: slot, value }]]);
  await expect(write).toBeDisabled();
  await expect(write).toContainText("Applying");
  await expect(page.locator("[data-vertex]")).toHaveCount(0);
  await expect(selected).toContainText("•");
  await ha.report(lite.detected);
  await expect(selected).toContainText("•");
  await ha.report({ [slot]: entityState(value) });
  await expect(selected).toHaveText("Zone 2");
  await expect(write).toBeHidden();
  await expect(page.getByRole("button", { name: "Edit zone", exact: true })).toBeVisible();
});

test("deleting a saved entry needs explicit approval and a matching empty readback", async ({
  page,
}) => {
  const door = "-1000:2000;1000:2000;1000:3000;-1000:3000";
  const ha = await openPro(page, { polygon_entry_1: door, polygon_entry_2: "unknown" });
  await openZones(page);
  const edit = page.getByRole("button", { name: "Edit zone", exact: true });
  const remove = page.getByRole("button", { name: "Delete zone" });
  const write = page.getByRole("button", { name: "Apply deletion" });
  await edit.click();
  await remove.click();
  await expect(page.getByRole("status")).toContainText("Delete Entry 1");
  await expect(page.getByRole("button", { name: "Coordinates" })).toBeHidden();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".zone-name")).toHaveText("Entry 1");
  await edit.click();
  await remove.click();
  expect(await ha.calls()).toEqual([]);
  await write.click();
  expect(await ha.calls()).toEqual([
    ["text", "set_value", { entity_id: "text.everything_presence_pro_polygon_entry_1", value: "" }],
  ]);
  await ha.report(proStates({ polygon_entry_2: "" }));
  await expect(page.getByText("Applying…")).toBeVisible();
  await ha.report(proStates({ polygon_entry_1: "" }));
  await expect(page.getByRole("status")).toHaveText("Applied");
  await expect(page.locator(".zone-name")).toHaveCount(0);
  await page.getByRole("button", { name: "Draw zone" }).click();
  await expect(remove).toBeHidden();
  await expect(page.getByRole("button", { name: "Apply" })).toBeDisabled();
});

test("an unfinished redraw cannot delete a zone and a stale deletion cannot overwrite it", async ({
  page,
}) => {
  const ha = await openDashboard(page, {
    config: liteConfig,
    states: { [slot]: entityState("0:1000;1000:1000;0:3000") },
  });
  await openZones(page);
  const edit = page.getByRole("button", { name: "Edit zone", exact: true });
  await edit.click();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Redraw" }).click();
  await expect(page.getByRole("button", { name: "Apply" })).toBeDisabled();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Cancel" }).click();
  await edit.click();
  await page.getByRole("button", { name: "Delete zone" }).click();
  await ha.report({ [slot]: entityState("0:1000;3000:1000;0:3000") });
  await expect(page.getByRole("alert")).toContainText("changed before deletion");
  await expect(page.getByRole("button", { name: "Apply deletion" })).toBeDisabled();
  await page.getByRole("button", { name: "Reload" }).click();
  await editCoordinates(page);
  await expect(page.getByRole("spinbutton", { name: "Vertex 2 X" })).toHaveValue("3");
  expect(await ha.calls()).toEqual([]);
});

test("a concurrent device edit blocks overwriting and allows export before reload", async ({
  page,
}) => {
  const ha = await openDashboard(page, {
    config: liteConfig,
    states: { ...lite.detected, [slot]: entityState("0:1000;1000:1000;0:3000") },
  });
  const x = page.getByRole("spinbutton", { name: "Vertex 2 X" });
  const write = page.getByRole("button", { name: "Apply" });
  await openZones(page);
  await editCoordinates(page);
  await change(x, "2");
  await expect(write).toBeEnabled();
  await x.fill("2.5");
  await ha.report({ [slot]: entityState("0:1000;3000:1000;0:3000") });
  await expect(x).toBeFocused();
  await x.press("Tab");
  await expect(page.getByRole("alert")).toContainText("changed while you were editing");
  await expect(write).toBeDisabled();
  await page.getByRole("button", { name: "Export points", exact: true }).click();
  const points = page.getByRole("textbox", { name: "Points (metres)" });
  await expect(page.getByRole("textbox")).toHaveCount(1);
  const exported: unknown = JSON.parse(await points.inputValue());
  expect(exported).toEqual([
    [0, 1],
    [2.5, 1],
    [0, 3],
  ]);

  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Reload" }).click();
  await editCoordinates(page);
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
  const write = page.getByRole("button", { name: "Apply" });
  await openZones(page);
  await page.getByRole("button", { name: "Edit zone", exact: true }).click();
  await vertex.scrollIntoViewIfNeeded();
  const box = await vertex.boundingBox();
  if (!box) throw new Error("Expected a draggable vertex");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 50, box.y, { steps: 5 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Coordinates" }).click();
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
      [firstSlot]: entityState("unknown"),
      [slot]: entityState("unknown"),
      "text.everything_presence_lite_polygon_zone_3": entityState("unknown"),
      "text.everything_presence_lite_polygon_zone_4": entityState("unknown"),
      "text.everything_presence_lite_polygon_exclusion_2": {
        state: "unknown",
        attributes: { friendly_name: "Everything Presence Lite Polygon Exclusion 2" },
      },
      [exclusion]: entityState("-1000:1000;1000:1000;1000:3000;-1000:3000"),
    },
  });
  const zones = await openZones(page);
  await expect(zones.locator("option")).toHaveText([
    "Zone 1",
    "Zone 2",
    "Zone 3",
    "Zone 4",
    "Exclusion Zone 1",
    "Exclusion Zone 2",
  ]);
  await expect(page.getByRole("img").getByText("Exclusion Zone 1", { exact: true })).toBeVisible();
  await zones.selectOption({ label: "Exclusion Zone 1" });
  await editCoordinates(page);
  const x = page.getByRole("spinbutton", { name: "Vertex 2 X" });
  const write = page.getByRole("button", { name: "Apply" });
  const error = page.getByRole("alert");
  await change(x, "-2");
  await expect(error).toContainText("edges must not cross");
  await expect(write).toBeDisabled();
  await change(x, "-0.9996");
  await expect(error).toContainText("after rounding to millimetres");
  await expect(write).toBeDisabled();
  expect(await ha.calls()).toEqual([]);

  // This corner is outside the 120° sector and the 6 m radius, but still on the grid.
  await change(x, "5.95");
  await expect(error).toHaveCount(0);
  await write.click();
  const value = "-1000:1000;5950:1000;1000:3000;-1000:3000";
  expect(await ha.calls()).toEqual([["text", "set_value", { entity_id: exclusion, value }]]);
  await ha.report({ [exclusion]: entityState(value) });
  await editCoordinates(page);
  await expect(x).toHaveValue("5.95");
});

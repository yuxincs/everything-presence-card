import { expect, test, type Page } from "@playwright/test";
import { openDashboard } from "./home-assistant.ts";
import { proStates } from "./pro.ts";

const slot = "text.everything_presence_pro_polygon_zone_1";
const saved = "-2000:2000;2000:2000;2000:4000;-2000:4000";

async function editor(page: Page, polygon = saved) {
  const ha = await openDashboard(page, {
    config: { entity_prefix: "everything_presence_pro" },
    states: proStates({
      tracking_detection_range: "600",
      polygon_zone_1: polygon,
      polygon_entry_1: "",
      occupancy: "off",
    }),
  });
  await page.getByRole("button", { name: "Edit zones", exact: true }).click();
  await page
    .getByRole("button", { name: polygon ? "Edit zone" : "Draw zone", exact: true })
    .click();
  await page.getByRole("button", { name: "Snap ¼ m" }).click();
  return ha;
}

// Work in the same metres as the visible grid for this six-metre fixture.
async function grid(page: Page) {
  const area = page.getByRole("img").locator(":scope > rect");
  await area.scrollIntoViewIfNeeded();
  const box = await area.boundingBox();
  if (!box) throw new Error("Expected the map grid");
  return (x: number, y: number): [number, number] => [
    box.x + ((x + 6) / 12) * box.width,
    box.y + ((6 - y) / 6) * box.height,
  ];
}

async function tapMap(page: Page, hasTouch: boolean, x: number, y: number) {
  const position = (await grid(page))(x, y);
  if (hasTouch) await page.touchscreen.tap(...position);
  else await page.mouse.click(...position);
}

test("a rectangle resumes after switching zones and saves only after Apply", async ({
  page,
  hasTouch,
}) => {
  const ha = await editor(page, "");
  await page.getByRole("button", { name: "Rectangle" }).click();
  const first = (await grid(page))(-2, 2);
  if (hasTouch) await page.touchscreen.tap(...first);
  else {
    // A small wobble must not turn a single tap into a tiny rectangle.
    await page.mouse.move(...first);
    await page.mouse.down();
    await page.mouse.move(first[0] + 2, first[1] - 2);
    await page.mouse.up();
  }
  const apply = page.getByRole("button", { name: "Apply" });
  await expect(apply).toBeDisabled();
  const picker = page.getByRole("combobox", { name: "Zone" });
  await picker.selectOption({ label: "Entry 1" });
  await picker.selectOption({ label: "Zone 1 •" });
  await expect(page.getByRole("status")).toHaveText("Tap the opposite corner");
  await tapMap(page, hasTouch, 2, 4);
  await expect(page.locator("[data-vertex]")).toHaveCount(4);
  expect(await ha.calls()).toEqual([]);
  await apply.click();
  expect(await ha.calls()).toEqual([["text", "set_value", { entity_id: slot, value: saved }]]);
  await ha.report(proStates({ polygon_zone_1: saved }));
  await expect(page.getByRole("status")).toHaveText("Applied");
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Signals", exact: true }).click();
  await expect(page.getByRole("complementary")).toBeVisible();
});

test("selecting the last corner lets you add a point on the closing edge", async ({
  page,
  hasTouch,
}) => {
  const ha = await editor(page);
  await tapMap(page, hasTouch, -2, 4);
  await page.getByRole("button", { name: "Add point", exact: true }).click();
  await tapMap(page, hasTouch, -3, 3);
  await expect(page.locator("[data-vertex]")).toHaveCount(5);
  expect(await ha.calls()).toEqual([]);
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  expect(await ha.calls()).toEqual([
    ["text", "set_value", { entity_id: slot, value: saved + ";-3000:3000" }],
  ]);
});

test("tapping an edge plus waits for placement before changing the polygon", async ({
  page,
  hasTouch,
}) => {
  const ha = await editor(page);
  const edge = page.locator('[data-insert="2"]');
  if (hasTouch) await edge.tap();
  else await edge.click();
  const apply = page.getByRole("button", { name: "Apply", exact: true });
  await expect(apply).toBeDisabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Zone" }).locator("option:checked")).toHaveText(
    "Zone 1",
  );
  await tapMap(page, hasTouch, 0, 4.75);
  await expect(page.locator("[data-vertex]")).toHaveCount(5);
  expect(await ha.calls()).toEqual([]);
  await apply.click();
  expect(await ha.calls()).toEqual([
    [
      "text",
      "set_value",
      { entity_id: slot, value: "-2000:2000;2000:2000;2000:4000;0:4750;-2000:4000" },
    ],
  ]);
});

test("removing the selected corner preserves at least three points", async ({ page, hasTouch }) => {
  const ha = await editor(page);
  const remove = page.getByRole("button", { name: "Remove point", exact: true });
  await tapMap(page, hasTouch, -2, 2);
  await remove.click();
  await expect(page.locator("[data-vertex]")).toHaveCount(3);
  await tapMap(page, hasTouch, 2, 2);
  await expect(remove).toBeDisabled();
  expect(await ha.calls()).toEqual([]);
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  expect(await ha.calls()).toEqual([
    ["text", "set_value", { entity_id: slot, value: "2000:2000;2000:4000;-2000:4000" }],
  ]);
});

test("cancelling placement or removing an inserted point leaves the saved zone untouched", async ({
  page,
  hasTouch,
}) => {
  const ha = await editor(page);
  const picker = page.getByRole("combobox", { name: "Zone" }).locator("option:checked");
  const apply = page.getByRole("button", { name: "Apply", exact: true });
  await tapMap(page, hasTouch, 0, 2);
  await page.getByRole("button", { name: "Cancel point placement" }).click();
  await expect(page.locator("[data-vertex]")).toHaveCount(4);
  await tapMap(page, hasTouch, 0, 2);
  await tapMap(page, hasTouch, 0, 1);
  await expect(picker).toHaveText("Zone 1 •");
  await expect(apply).toBeEnabled();
  await tapMap(page, hasTouch, 0, 1);
  await page.getByRole("button", { name: "Remove point", exact: true }).click();
  await expect(picker).toHaveText("Zone 1");
  await expect(apply).toBeDisabled();
  expect(await ha.calls()).toEqual([]);
});

test("short edges select the nearest corner and cannot edit a replacement polygon", async ({
  page,
  hasTouch,
}) => {
  const ha = await editor(page, "-2000:2000;-1750:2250;2000:2000;2000:4000;-2000:4000");
  await tapMap(page, hasTouch, -2, 2);
  await expect(page.getByText("Point 1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add point", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("place the new point");
  await ha.report(proStates({ polygon_zone_1: saved }));
  await expect(page.getByRole("status")).toBeHidden();
  await tapMap(page, hasTouch, -1, 1);
  await expect(page.locator("[data-vertex]")).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Apply" })).toBeDisabled();
  expect(await ha.calls()).toEqual([]);
});

test("the twentieth point prevents further insertions on the map and in coordinates", async ({
  page,
  hasTouch,
}) => {
  const polygon = Array.from({ length: 20 }, (_, i) => {
    const angle = (i * Math.PI) / 10;
    return `${Math.round(2000 * Math.cos(angle))}:${3000 + Math.round(2000 * Math.sin(angle))}`;
  }).join(";");
  const ha = await editor(page, polygon);
  await expect(page.locator("[data-insert]")).toHaveCount(0);
  await tapMap(page, hasTouch, 2, 3);
  await expect(page.getByRole("button", { name: "Add point", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Deselect point" }).click();
  await page.getByRole("button", { name: "Coordinates" }).click();
  await expect(page.getByRole("button", { name: "Insert after vertex 20" })).toBeDisabled();
  expect(await ha.calls()).toEqual([]);
});

test("drag a rectangle, then drag an edge handle to insert a corner", async ({ page }) => {
  const ha = await editor(page, "");
  await page.getByRole("button", { name: "Rectangle" }).click();
  const at = await grid(page);
  await page.mouse.move(...at(-2, 2));
  await page.mouse.down();
  await page.mouse.move(...at(2, 4), { steps: 5 });
  await page.mouse.up();
  await expect(page.locator("[data-vertex]")).toHaveCount(4);
  await page.getByRole("button", { name: "Coordinates" }).click();
  await page.getByRole("spinbutton", { name: "Vertex 2 X" }).focus();
  const map = await grid(page);
  await page.mouse.move(...map(0, 2));
  await page.mouse.down();
  await page.mouse.move(...map(0, 1.25), { steps: 4 });
  await page.mouse.up();
  await expect(page.getByRole("spinbutton")).toHaveCount(10);
  await expect(page.getByRole("spinbutton", { name: "Vertex 2 Y" })).toHaveValue("1.25");
  await page.getByRole("button", { name: "Apply" }).click();
  expect(await ha.calls()).toEqual([
    [
      "text",
      "set_value",
      { entity_id: slot, value: "-2000:2000;0:1250;2000:2000;2000:4000;-2000:4000" },
    ],
  ]);
});

test("dragging a zone to the boundary keeps its shape and updates the coordinate fields", async ({
  page,
}) => {
  const ha = await editor(page);
  await page.getByRole("button", { name: "Coordinates" }).click();
  const x = page.getByRole("spinbutton", { name: "Vertex 1 X" });
  await x.focus();
  const at = await grid(page);
  await page.mouse.move(...at(0, 3));
  await page.mouse.down();
  await page.mouse.move(...at(6, 3), { steps: 4 });
  await page.mouse.up();
  await expect(x).toHaveValue("2");
  await expect(page.getByRole("spinbutton", { name: "Vertex 3 X" })).toHaveValue("6");
  expect(await ha.calls()).toEqual([]);
  await page.getByRole("button", { name: "Apply" }).click();
  expect(await ha.calls()).toEqual([
    ["text", "set_value", { entity_id: slot, value: "2000:2000;6000:2000;6000:4000;2000:4000" }],
  ]);
});

test("keyboard insertion on the closing edge requires a valid corner and keeps exact input", async ({
  page,
}) => {
  const ha = await editor(page);
  await page.getByRole("button", { name: "Coordinates" }).click();
  await page.getByRole("button", { name: "Insert after vertex 4" }).press("Enter");
  const apply = page.getByRole("button", { name: "Apply" });
  await expect(apply).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText("Move vertex 5");
  const x = page.getByRole("spinbutton", { name: "Vertex 5 X" });
  await x.fill("-3.08");
  await x.press("Tab");
  await apply.click();
  expect(await ha.calls()).toEqual([
    ["text", "set_value", { entity_id: slot, value: saved + ";-3080:3000" }],
  ]);
});

test("moving the card between dashboard and editor cancels an unfinished drag", async ({
  page,
}) => {
  const ha = await editor(page);
  const at = await grid(page);
  await page.mouse.move(...at(0, 3));
  await page.mouse.down();
  await page.mouse.move(...at(2, 3));
  await ha.setEditing(true);
  await page.mouse.up();
  await ha.setEditing(false);
  await ha.report(proStates({ occupancy: "on" }));
  await expect(page.getByRole("banner")).toContainText("Occupied");
  await page.getByRole("button", { name: "Coordinates" }).click();
  await expect(page.getByRole("spinbutton", { name: "Vertex 1 X" })).toHaveValue("-2");
  await expect(page.getByRole("button", { name: "Apply" })).toBeDisabled();
  expect(await ha.calls()).toEqual([]);
});

test("a changed device polygon during a drag blocks the stale write", async ({ page }) => {
  const ha = await editor(page);
  const at = await grid(page);
  await page.mouse.move(...at(0, 3));
  await page.mouse.down();
  await page.mouse.move(...at(1, 3));
  await ha.report(proStates({ polygon_zone_1: "0:0;2000:0;2000:2000" }));
  await page.mouse.up();
  await expect(page.getByRole("alert")).toContainText("changed while you were editing");
  await expect(page.getByRole("button", { name: "Apply" })).toBeDisabled();
  expect(await ha.calls()).toEqual([]);
});

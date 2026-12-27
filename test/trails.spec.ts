import { expect, test } from "@playwright/test";
import { openDashboard } from "./home-assistant.ts";
import { proStates } from "./pro.ts";
import lite from "./testdata/lite.json" with { type: "json" };

test("each Pro target leaves its own trail until it disappears", async ({ page }) => {
  const ha = await openDashboard(page, {
    config: { entity_prefix: "everything_presence_pro" },
    states: proStates({
      target_1_active: "on",
      target_1_x: "0",
      target_1_y: "1900",
      target_3_x: "-1000",
      target_3_y: "2300",
    }),
  });
  const trails = page.locator("[data-trail]");
  await expect(trails).toHaveCount(0);
  await ha.report(
    proStates({ target_1_x: "900", target_1_y: "2500", target_3_x: "-2000", target_3_y: "3000" }),
  );
  await expect(trails).toHaveCount(2);
  await ha.report(proStates({ target_1_active: "off" }));
  await expect(trails).toHaveAttribute("data-trail", "3");
  await ha.report(proStates({ target_1_active: "on", target_1_x: "2500", target_3_y: "unknown" }));
  await expect(trails).toHaveCount(0);
  await ha.report(proStates({ target_3_y: "4000" }));
  await expect(trails).toHaveCount(0);
  expect(await ha.calls()).toEqual([]);
});

test("Lite movement fades without new readings and repeated positions never renew it", async ({
  page,
}) => {
  await page.clock.install();
  const ha = await openDashboard(page, {
    config: { entity_prefix: "everything_presence_lite" },
    states: lite.detected,
  });
  await ha.report(lite.moved);
  const path = page.locator("[data-trail] path");
  await expect(path).toBeVisible();
  await expect(path).toHaveCSS("pointer-events", "none");
  // Finish the browser's fade without waiting five seconds in real time.
  await path.evaluate((el) => el.getAnimations().forEach((animation) => animation.finish()));
  await expect(path).toHaveCSS("opacity", "0");
  await page.clock.fastForward(3000);
  await ha.report(lite.moved);
  await expect(path).toHaveCount(1);
  await expect(path).toHaveCSS("opacity", "0");
  await page.clock.fastForward(3000);
  await ha.report(lite.detected);
  await expect(path).toHaveCount(0);
  await ha.report(lite.moved);
  await expect(path).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(path).toBeHidden();
  await expect(page.locator("[data-xy-target]")).toBeVisible();
});

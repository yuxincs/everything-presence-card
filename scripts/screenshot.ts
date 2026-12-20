import { chromium } from "@playwright/test";
import { livingRoom, movement, sampleMs } from "../demo/living-room.ts";
import { openDashboard } from "../test/home-assistant.ts";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 780, height: 1200 },
    deviceScaleFactor: 2,
    colorScheme: "dark",
    reducedMotion: "no-preference",
  });
  // Replay the same sensor samples as the demo without waiting in real time.
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(10_000);
  const ha = await openDashboard(page, livingRoom);
  for (const sample of movement.slice(1)) {
    await page.clock.fastForward(sampleMs);
    await ha.report(sample);
  }
  await page.addStyleTag({ content: "body { margin: 0; }" });

  const card = page.locator("everything-presence-card");
  await card
    .getByRole("img", { name: /Radar coverage/ })
    .locator("[data-trail]")
    .nth(1)
    .waitFor();
  await card.screenshot({ path: "_site/preview.png", omitBackground: true });
} finally {
  await browser.close();
}

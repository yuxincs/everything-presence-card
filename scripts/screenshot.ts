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
  const card = page.locator("everything-presence-card");
  for (const sample of movement.slice(1)) {
    // The virtual clock advances JS timers, but existing CSS fades use real time.
    await card.evaluate((element, ms) => {
      for (const fade of element.shadowRoot!.getAnimations()) {
        fade.pause();
        fade.currentTime = Number(fade.currentTime) + ms;
      }
    }, sampleMs);
    await page.clock.fastForward(sampleMs);
    await ha.report(sample);
  }
  await page.addStyleTag({ content: "body { margin: 0; }" });

  await card
    .getByRole("img", { name: /Radar coverage/ })
    .locator("[data-trail]")
    .nth(1)
    .waitFor();
  await card.screenshot({ path: "_site/preview.png", omitBackground: true });
} finally {
  await browser.close();
}

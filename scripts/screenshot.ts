import { chromium } from "@playwright/test";
import { livingRoom } from "../demo/living-room.ts";
import { openDashboard } from "../test/home-assistant.ts";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 780, height: 1200 },
    deviceScaleFactor: 2,
    colorScheme: "dark",
  });
  await openDashboard(page, livingRoom);
  await page.addStyleTag({ content: "body { margin: 0; }" });

  const card = page.locator("everything-presence-card");
  await card.getByRole("img", { name: /Radar coverage/ }).waitFor();
  await card.screenshot({ path: "_site/preview.png", omitBackground: true });
} finally {
  await browser.close();
}

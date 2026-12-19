import type { Page } from "@playwright/test";
import type { EverythingPresenceCard } from "../src/everything-presence-card.ts";
import type { CardConfig, HomeAssistant, ServiceCall } from "../src/types.ts";

type States = HomeAssistant["states"];

declare global {
  interface Window {
    homeAssistant: {
      report(changes: States): void;
      calls: ServiceCall[];
      moreInfo?: string;
      rejectNext?: string;
    };
  }
}

interface Dashboard {
  states: States;
  config?: CardConfig;
  edit?: boolean;
}

export async function openDashboard(page: Page, dashboard: Dashboard) {
  // Serve only the dashboard shell and the same ES module that HACS installs.
  const origin = "http://homeassistant.test";
  await page.route("**/*", (route) => {
    switch (route.request().url()) {
      case origin + "/":
        return route.fulfill({
          contentType: "text/html",
          body: `<!doctype html>
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <script type="module" src="/local/everything-presence-card.js"></script>
            <body></body>`,
        });
      case origin + "/local/everything-presence-card.js":
        return route.fulfill({
          path: "dist/everything-presence-card.js",
          contentType: "text/javascript",
        });
      default:
        return route.abort();
    }
  });
  await page.goto(origin);

  await page.evaluate(({ states, config, edit }: Dashboard) => {
    const type = "everything-presence-card";
    function isCard(
      ctor: CustomElementConstructor | undefined,
    ): ctor is typeof EverythingPresenceCard {
      return ctor !== undefined && "getConfigElement" in ctor && "getStubConfig" in ctor;
    }
    const Card = customElements.get(type);
    if (!isCard(Card) || window.customCards?.filter((entry) => entry.type === type).length !== 1) {
      throw new Error("Expected the module to register one Everything Presence card");
    }

    const card = document.createElement(type);
    const editor = edit ? Card.getConfigElement() : undefined;
    const initial = config ?? Card.getStubConfig();
    card.setConfig(initial);
    if (editor) {
      editor.setConfig(initial);
      document.body.addEventListener("config-changed", (event) =>
        card.setConfig(event.detail.config),
      );
      document.body.append(editor);
    }
    document.body.append(card);
    document.body.addEventListener("hass-more-info", (event) => {
      window.homeAssistant.moreInfo = event.detail.entityId;
    });

    function callService(...args: ServiceCall) {
      const host = window.homeAssistant;
      host.calls.push(args);
      if (host.rejectNext) {
        const message = host.rejectNext;
        delete host.rejectNext;
        return Promise.reject(new Error(message));
      }
      // An accepted request is separate from the next device state update.
      return Promise.resolve();
    }

    window.homeAssistant = {
      calls: [],
      report(changes) {
        states = { ...states, ...changes };
        const hass = { states, callService };
        card.hass = hass;
        if (editor) editor.hass = hass;
      },
    };
    window.homeAssistant.report({});
  }, dashboard);

  return {
    report: (changes: States) =>
      page.evaluate((patch) => window.homeAssistant.report(patch), changes),
    calls: () => page.evaluate(() => window.homeAssistant.calls),
    moreInfo: () => page.evaluate(() => window.homeAssistant.moreInfo),
    rejectNext: (message: string) =>
      page.evaluate((reason) => {
        window.homeAssistant.rejectNext = reason;
      }, message),
  };
}

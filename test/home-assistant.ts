import type { Page } from "@playwright/test";
import { installPreviewTheme } from "../demo/theme.ts";
import type { EverythingPresenceCard } from "../src/everything-presence-card.ts";
import type { CardConfig, HomeAssistant, ServiceCall } from "../src/types.ts";

type States = HomeAssistant["states"];
type Registries = Pick<HomeAssistant, "devices" | "entities" | "areas" | "user">;

declare global {
  interface Window {
    homeAssistant: {
      config: CardConfig;
      setEditing(open: boolean): void;
      userData: Record<string, unknown>;
      callWS: NonNullable<HomeAssistant["callWS"]>;
      report(changes: States, registries?: Registries): void;
      calls: ServiceCall[];
      moreInfo?: string;
      rejectNext?: string;
    };
  }
}

interface Dashboard extends Registries {
  states: States;
  config?: CardConfig;
  edit?: boolean;
  userData?: Record<string, unknown>;
}

// Simulate the two HA pickers using real form controls. Like HA's fireEvent,
// these dispatch a plain Event with a detail property.
export async function installDashboardPickers(page: Page) {
  await page.addInitScript(() => {
    function notify(host: HTMLElement, type: string, value: unknown) {
      const event = new Event(type, { bubbles: true, composed: true });
      host.dispatchEvent(Object.assign(event, { detail: { value } }));
    }

    customElements.define(
      "ha-form",
      class extends HTMLElement {
        private readonly device = document.createElement("select");
        set data(config: CardConfig) {
          this.device.value = config.device_id ?? "";
        }
        set schema(
          fields: {
            name: string;
            selector: { select?: { options: { label: string; value: string }[] } };
          }[],
        ) {
          const device = this.device;
          device.ariaLabel = "Device";
          device.replaceChildren(new Option());
          const select = fields.find((field) => field.name === "device_id")?.selector.select;
          for (const { label, value } of select?.options ?? [])
            device.add(new Option(label, value));
          device.onchange = () => notify(this, "value-changed", { device_id: device.value });
          this.replaceChildren(device);
        }
      },
    );

    customElements.define(
      "ha-select",
      class extends HTMLElement {
        private readonly root = this.attachShadow({ mode: "open" });
        value = "";
        set options(options: { label: string; value: string }[]) {
          const zone = document.createElement("select");
          zone.ariaLabel = this.ariaLabel;
          for (const { label, value } of options) zone.add(new Option(label, value));
          zone.value = this.value;
          zone.onchange = () => notify(this, "selected", zone.value);
          this.root.replaceChildren(zone);
        }
      },
    );
  });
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
  const theme = await page.evaluateHandle(installPreviewTheme);

  await theme.evaluate((styleControls, input: Dashboard) => {
    const { config, edit, userData, states: initialStates, ...registries } = input;
    let states = initialStates;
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
    styleControls(card);
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-label", "Edit card");
    let editor: ReturnType<typeof Card.getConfigElement> | undefined;
    const initial = config ?? Card.getStubConfig();
    card.setConfig(initial);
    dialog.addEventListener("config-changed", (event) => {
      window.homeAssistant.config = event.detail.config;
      card.setConfig(event.detail.config);
    });
    document.body.append(card, dialog);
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
      config: initial,
      userData: userData ?? {},
      callWS(message) {
        const data = window.homeAssistant.userData;
        if (message.type === "frontend/get_user_data")
          return Promise.resolve({ value: data[message.key] ?? null });
        data[message.key] = message.value;
        return Promise.resolve();
      },
      calls: [],
      setEditing(open) {
        if (open === !!editor) return;
        if (open) {
          editor = Card.getConfigElement();
          styleControls(editor);
          editor.setConfig(this.config);
          editor.hass = { ...registries, states, callService };
          // The dashboard hosts the settings alongside a separate card preview.
          dialog.append(editor, card);
          dialog.showModal();
        } else {
          dialog.close();
          editor?.remove();
          editor = undefined;
          document.body.prepend(card);
        }
      },
      report(changes, updates) {
        Object.assign(registries, updates);
        states = { ...states, ...changes };
        const hass = { ...registries, states, callService, callWS: this.callWS };
        card.hass = hass;
        if (editor) editor.hass = hass;
      },
    };
    window.homeAssistant.report({});
    if (edit) window.homeAssistant.setEditing(true);
  }, dashboard);

  return {
    config: () => page.evaluate(() => window.homeAssistant.config),
    userData: () => page.evaluate(() => window.homeAssistant.userData),
    setEditing: (open: boolean) =>
      page.evaluate((value) => window.homeAssistant.setEditing(value), open),
    report: (changes: States, updates: Registries = {}) =>
      page.evaluate(({ patch, registry }) => window.homeAssistant.report(patch, registry), {
        patch: changes,
        registry: updates,
      }),
    calls: () => page.evaluate(() => window.homeAssistant.calls),
    moreInfo: () => page.evaluate(() => window.homeAssistant.moreInfo),
    rejectNext: (message: string) =>
      page.evaluate((reason) => {
        window.homeAssistant.rejectNext = reason;
      }, message),
  };
}

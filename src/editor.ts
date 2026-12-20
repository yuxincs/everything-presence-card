import { devicePicker } from "./devices.ts";
import { eventValue } from "./dom.ts";
import { editorStyles } from "./styles.ts";
import type { CardConfig, HomeAssistant } from "./types.ts";

function schema(options: { label: string; value: string }[]) {
  return [
    { name: "title", selector: { text: {} } },
    { name: "device_id", selector: { select: { mode: "dropdown", options } } },
  ];
}

export class EverythingPresenceCardEditor extends HTMLElement {
  private readonly controls = customElements.get("ha-form")
    ? { form: document.createElement("ha-form") }
    : { title: document.createElement("input"), device: document.createElement("select") };
  private readonly empty = document.createElement("p");
  private ha?: HomeAssistant;
  private config: CardConfig = {};
  private picker = devicePicker(undefined, {});

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${editorStyles}</style>`;
    const { form, title, device } = this.controls;
    if (form) {
      Object.assign(form, {
        schema: schema([]),
        computeLabel: ({ name }: { name: string }) => (name === "title" ? "Title" : "Device"),
      });
      form.addEventListener("value-changed", (event) => {
        event.stopPropagation();
        const data = eventValue(event);
        if (!data || typeof data !== "object") return;
        this.save(
          "title" in data && typeof data.title === "string" ? data.title : "",
          "device_id" in data && typeof data.device_id === "string" ? data.device_id : "",
        );
      });
      root.append(form);
    } else {
      root.append(label("Title", title), label("Device", device));
      root.addEventListener("change", () => this.save(title.value.trim(), device.value));
    }
    this.empty.textContent = "No Everything Presence devices found.";
    this.empty.setAttribute("role", "status");
    this.empty.hidden = true;
    root.append(this.empty);
  }

  set hass(hass: HomeAssistant) {
    if (this.controls.form) Object.assign(this.controls.form, { hass });
    const previous = this.ha;
    this.ha = hass;
    if (
      hass.entities &&
      hass.devices &&
      previous?.entities === hass.entities &&
      previous.devices === hass.devices &&
      previous.areas === hass.areas &&
      this.picker.options.some(({ value }) => !value.startsWith("prefix:"))
    )
      return;
    this.refresh(false);
  }

  setConfig(config: CardConfig) {
    // Preserve Home Assistant's layout and visibility settings on edits.
    const next: Record<string, unknown> = { ...config };
    for (const key of [
      "zones",
      "entities",
      "bounds",
      "radar",
      "targets",
      "presence_entities",
      "polygon_mode_entity",
    ])
      delete next[key];
    this.config = next;
    this.refresh(true);
  }

  private refresh(reset: boolean) {
    const { form, title, device } = this.controls;
    const { options, selected } = devicePicker(this.ha, this.config);
    this.empty.hidden = !this.ha || !!options.length;
    const changed = JSON.stringify(options) !== JSON.stringify(this.picker.options);
    if (!reset && !changed && selected === this.picker.selected) return;
    this.picker = { options, selected };
    if (form) {
      if (changed) Object.assign(form, { schema: schema(options) });
      Object.assign(form, { data: { title: this.config.title, device_id: selected || undefined } });
    } else {
      if (reset) title.value = this.config.title ?? "";
      if (changed || reset)
        device.replaceChildren(
          new Option("Select a device", ""),
          ...options.map(({ label, value }) => new Option(label, value)),
        );
      device.value = selected;
      device.disabled = !options.length;
      title.placeholder =
        options.find(({ value }) => value === selected)?.label ?? "Everything Presence";
    }
  }

  private save(title: string, selected: string) {
    if (selected && !this.picker.options.some(({ value }) => value === selected)) return;
    const config: CardConfig = { ...this.config, title };
    if (!title) delete config.title;
    if (selected !== this.picker.selected) {
      delete config.device_id;
      delete config.entity_prefix;
      if (selected.startsWith("prefix:")) config.entity_prefix = selected.slice(7);
      else if (selected) config.device_id = selected;
    }
    this.setConfig(config);
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        bubbles: true,
        composed: true,
        detail: { config },
      }),
    );
  }
}

function label(text: string, field: HTMLElement) {
  const label = document.createElement("label");
  label.append(text, field);
  return label;
}

import { defaultTitle, normalizeConfig } from "./config.ts";
import { entityPrefixes } from "./discovery.ts";
import { errorMessage, esc } from "./dom.ts";
import { editorStyles } from "./styles.ts";
import type { CardConfig, HomeAssistant } from "./types.ts";

export class EverythingPresenceCardEditor extends HTMLElement {
  private readonly root = this.attachShadow({ mode: "open" });
  private readonly titleInput = document.createElement("input");
  private readonly prefixInput = document.createElement("input");
  private readonly suggestions = document.createElement("datalist");
  private readonly error = document.createElement("p");
  private config: CardConfig = {};

  constructor() {
    super();
    this.root.innerHTML = `<style>${editorStyles}</style>`;
    this.prefixInput.placeholder = "living_room";
    this.prefixInput.autocapitalize = "none";
    this.prefixInput.spellcheck = false;
    this.prefixInput.setAttribute("list", "prefixes");
    this.prefixInput.addEventListener("input", () => this.validatePrefix());
    this.suggestions.id = "prefixes";
    this.error.className = "error";
    this.error.setAttribute("role", "alert");
    this.root.append(
      label("Title", this.titleInput),
      label("Entity prefix", this.prefixInput),
      this.suggestions,
      this.error,
    );
    this.root.addEventListener("change", () => this.save());
  }

  set hass(hass: HomeAssistant) {
    const options = entityPrefixes(hass.states)
      .map((prefix) => `<option value="${esc(prefix)}"></option>`)
      .join("");
    if (this.suggestions.innerHTML !== options) this.suggestions.innerHTML = options;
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
    this.titleInput.value = config.title ?? "";
    this.prefixInput.value = config.entity_prefix ?? "";
    this.titleInput.placeholder = defaultTitle(this.prefixInput.value);
    this.validatePrefix();
  }

  private validatePrefix() {
    try {
      normalizeConfig({ entity_prefix: this.prefixInput.value.trim() });
      this.prefixInput.removeAttribute("aria-invalid");
      this.error.textContent = "";
    } catch (error) {
      this.prefixInput.setAttribute("aria-invalid", "true");
      this.error.textContent = errorMessage(error);
    }
  }

  reportValidity() {
    if (!this.error.textContent) return true;
    this.prefixInput.focus();
    return false;
  }

  private save() {
    if (this.error.textContent) return;
    const title = this.titleInput.value.trim();
    const entity_prefix = this.prefixInput.value.trim();
    const config: CardConfig = { ...this.config, title, entity_prefix };
    if (!title) delete config.title;
    if (!entity_prefix) delete config.entity_prefix;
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

function label(text: string, input: HTMLInputElement) {
  const label = document.createElement("label");
  label.append(text, input);
  return label;
}

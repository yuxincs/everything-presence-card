import { JSDOM } from "jsdom";

export const { window } = new JSDOM();
export const { document, customElements } = window;

// Use the same DOM implementation for custom elements and their events.
Object.assign(globalThis, {
  window,
  document,
  customElements,
  HTMLElement: window.HTMLElement,
  CustomEvent: window.CustomEvent,
});

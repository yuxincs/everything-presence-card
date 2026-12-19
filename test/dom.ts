import { JSDOM } from "jsdom";

const { window } = new JSDOM();

// Use the same DOM implementation for custom elements and their events.
Object.assign(globalThis, {
  window,
  document: window.document,
  customElements: window.customElements,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  HTMLSelectElement: window.HTMLSelectElement,
  HTMLTextAreaElement: window.HTMLTextAreaElement,
  SVGElement: window.SVGElement,
  CustomEvent: window.CustomEvent,
});

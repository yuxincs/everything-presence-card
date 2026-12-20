// The standalone preview and browser tests have no dashboard to provide these.
export function installPreviewTheme() {
  const theme = document.createElement("style");
  theme.textContent = `
    :root {
      color-scheme: light dark;
      --primary-color: #009ac7;
      --primary-text-color: light-dark(#141414, #eee);
      --secondary-text-color: light-dark(#5e5e5e, #b3b3b3);
      --card-background-color: light-dark(white, #1c1c1c);
      --text-primary-color: white;
      --text-light-primary-color: #212121;
      --divider-color: color-mix(in srgb, currentColor 12%, transparent);
      --state-active-color: #ffc107;
      --success-color: #43a047;
      --error-color: #db4437;
      --warning-color: #ffa600;
      --ha-space-1: 4px;
      --ha-space-2: 8px;
      --ha-space-4: 16px;
      --ha-border-radius-pill: 999px;
      --ha-font-size-s: 12px;
      --ha-font-size-m: 14px;
      --ha-font-weight-medium: 500;
      --ha-font-weight-bold: 700;
      font: 14px/1.6 Roboto, system-ui, sans-serif;
      color: var(--primary-text-color);
    }`;
  document.head.append(theme);

  customElements.define(
    "ha-card",
    class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: "open" }).innerHTML = `
        <style>
          :host {
            display: block;
            color: var(--primary-text-color);
            background: var(--ha-card-background, var(--card-background-color));
            border: 1px solid var(--divider-color);
            border-radius: 12px;
          }
          ::slotted(.card-header) { font-size: 24px; line-height: 1.2; padding: 20px 16px 16px; }
          ::slotted(.card-content) { padding: 0 16px 16px; }
          ::slotted(.card-actions) { border-top: 1px solid var(--divider-color); padding: 8px; }
        </style>
        <slot></slot>`;
      }
    },
  );
}

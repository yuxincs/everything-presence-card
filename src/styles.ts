const sharedStyles = /* css */ `
  :host {
    display: block;
    color: var(--primary-text-color, #e7edf4);
    font: 14px var(--paper-font-body1_-_font-family, system-ui);
  }
  * { box-sizing: border-box; }
  small, .muted { color: var(--secondary-text-color, #9aaabd); font-size: 12px; }
  .error { color: var(--error-color, #ff9c9c); }

  button, input, select, textarea { font: inherit; color: inherit; }
  button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible {
    outline: 2px solid var(--primary-color, #63d8ba);
    outline-offset: 2px;
  }
  input, select, textarea {
    background: var(--input-fill-color, var(--secondary-background-color, #202d3b));
    border: 1px solid var(--divider-color, #354456);
    border-radius: 8px;
    padding: 9px;
    min-width: 0;
    max-width: 100%;
  }
  textarea { width: 100%; resize: vertical; font: 12px ui-monospace, monospace; }
`;

export const editorStyles = /* css */ `
  ${sharedStyles}
  label { display: block; margin: 16px 0; }
  label input { display: block; width: 100%; margin-top: 6px; }
  textarea { margin-top: 6px; }
  p { line-height: 1.6; }
`;

export const styles = /* css */ `
  ${sharedStyles}
  ha-card {
    display: block;
    overflow: hidden;
    background: var(--ha-card-background, var(--card-background-color, #151e2a));
    border: 1px solid var(--divider-color, #2a3746);
    border-radius: var(--ha-card-border-radius, 20px);
  }
  header {
    padding: 22px 24px 16px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  h2 { font-size: 19px; margin: 0 0 4px; font-weight: 650; }
  .badge {
    background: var(--secondary-background-color, #202e3c);
    padding: 6px 10px;
    border-radius: 20px;
    font-size: 11px;
    color: var(--primary-color, #63d8ba);
  }
  .body { padding: 20px 24px 24px; }
  .note {
    padding: 12px 14px;
    border-radius: 10px;
    background: var(--secondary-background-color, #202d3b);
    font-size: 12px;
    line-height: 1.6;
    margin-bottom: 16px;
  }
  .message {
    padding: 12px 24px;
    border-top: 1px solid var(--divider-color, #2a3746);
    white-space: pre-wrap;
    font-size: 13px;
  }

  button {
    cursor: pointer;
    background: var(--secondary-background-color, #243243);
    border: 1px solid var(--divider-color, #354456);
    border-radius: 9px;
    padding: 9px 12px;
  }
  button:hover { filter: brightness(1.13); }
  button:disabled { opacity: 0.45; cursor: default; }
  button.primary {
    background: var(--primary-color, #63d8ba);
    color: var(--text-primary-color, #10231f);
    border-color: transparent;
  }
  button.link { background: none; border: 0; padding: 0; text-align: left; }
  .toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 12px 0; }
  .toolbar select { flex: 1; min-width: 110px; }

  .radar-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 160px;
    gap: 14px;
    align-items: start;
  }
  .radar-plot { min-width: 0; }
  svg {
    display: block;
    width: 100%;
    max-height: 460px;
    aspect-ratio: 1;
    background: var(--secondary-background-color, #111d29);
    border-radius: 12px;
    touch-action: none;
    user-select: none;
  }
  svg polygon { vector-effect: non-scaling-stroke; }
  svg circle.vertex {
    cursor: grab;
    fill: var(--primary-color, #63d8ba);
    stroke: #fff;
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }
  .legend {
    display: flex;
    justify-content: space-between;
    margin-top: 8px;
    font-size: 11px;
    color: var(--secondary-text-color, #9aaabd);
  }

  .presence-panel {
    padding: 12px;
    background: var(--secondary-background-color, #202d3b);
    border-radius: 12px;
  }
  .presence-panel h3 { font-size: 13px; margin: 0 0 12px; }
  .signal {
    display: flex;
    flex-direction: column;
    align-items: start;
    gap: 6px;
    padding: 9px 0;
    border-bottom: 1px solid var(--divider-color, #2a3746);
  }
  .signal:last-child { border-bottom: 0; }
  .signal button { font-size: 12px; overflow-wrap: anywhere; }
  .signal-state { font-size: 11px; display: flex; gap: 6px; align-items: center; }
  .signal-state:before {
    content: "";
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: currentColor;
  }
  .signal-state.detected { color: var(--primary-color, #63d8ba); }
  .signal-state.clear { color: var(--secondary-text-color, #9aaabd); }
  .signal-state.unknown { color: #e7a85a; }

  .write-target { display: flex; align-items: center; gap: 10px; padding: 12px 0; }
  .write-target code {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: 11px ui-monospace, monospace;
  }
  .write-target button { flex-shrink: 0; font-size: 12px; }
  .write-target > .muted { max-width: 110px; }

  input[type=number] { width: 100px; }
  .vertices { max-height: 200px; overflow: auto; margin-top: 12px; }
  .vertex-row { display: flex; align-items: center; gap: 8px; padding: 6px 0; }
  .vertex-row label { flex: 1; }
  .vertex-row input { width: 100%; }
  .vertex-row span { width: 20px; }

  @media (max-width: 600px) {
    .radar-layout { grid-template-columns: 1fr; }
    .signal-list {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
      gap: 0 12px;
    }
  }

  @media (max-width: 420px) {
    header { padding: 18px 16px 12px; }
    .body { padding: 16px; }
    .vertex-row { gap: 4px; }
  }
`;

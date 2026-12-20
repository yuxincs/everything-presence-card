const sharedStyles = /* css */ `
  :host {
    display: block;
    color: var(--primary-text-color, #e7edf4);
    font: 14px var(--paper-font-body1_-_font-family, system-ui);
  }
  * { box-sizing: border-box; }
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
  label { display: block; margin-block: var(--ha-space-4); }
  input, select { box-sizing: border-box; width: 100%; font: inherit; padding: var(--ha-space-2); }
  p { color: var(--secondary-text-color); }
`;

export const styles = /* css */ `
  ${sharedStyles}
  ha-card {
    --accent: var(--primary-color, #66e3cb);
    --muted: var(--secondary-text-color, #a3b6c6);
    --line: var(--divider-color, #2b3d4e);
    --pad: clamp(12px, 4cqi, 22px);
    display: block;
    container-type: inline-size;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: var(--ha-card-border-radius, 18px);
    background: var(--ha-card-background, var(--card-background-color, #12202c));
  }
  button, h2, header, footer, .tools, .summary, .applied, .export, .mode-note, [data-presence] {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  button {
    cursor: pointer;
    color: inherit;
    background: none;
    border: 0;
    border-radius: 10px;
    min-height: 40px;
    padding: 0 10px;
    justify-content: center;
    font-weight: 550;
  }
  button:enabled:hover { background: color-mix(in srgb, currentColor 8%, transparent); }
  button:disabled { opacity: .45; cursor: default; }
  button.primary {
    background: var(--accent);
    color: var(--text-primary-color, #072723);
    padding: 0 16px;
    font-weight: 650;
    white-space: nowrap;
  }
  button.primary:enabled:hover { background: var(--accent); filter: brightness(1.07); }
  .icon {
    width: 18px;
    height: 18px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
    pointer-events: none;
  }
  [aria-expanded=true] .icon:last-child { transform: rotate(180deg); }
  header, footer, [data-presence], .export, .mode-note { justify-content: space-between; }
  header { padding: 10px var(--pad); }
  h2 { font-size: clamp(16px, 4.5cqi, 20px); font-weight: 620; margin: 0; min-width: 0; letter-spacing: -.02em; }
  h2 span { overflow-wrap: anywhere; }
  h2 .icon { width: 23px; height: 23px; color: var(--accent); }
  .signals-toggle { padding: 0 5px; margin-right: -5px; color: var(--muted); }
  .summary, .applied { white-space: nowrap; color: var(--muted); font-size: 13px; font-weight: 550; }
  .summary::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
  .summary.active, .applied { color: var(--accent); }
  aside { padding: 0 var(--pad) 10px; }
  [data-presence] { min-height: 40px; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
  [data-presence] button { display: block; margin-left: -10px; padding: 7px 10px; text-align: left; }
  [data-presence] small { display: block; color: var(--muted); font-size: 12px; font-weight: 400; }
  .setup, .message { margin: 0; padding: 0 var(--pad) 16px; }
  .setup { color: var(--muted); }

  .radar-plot { background: #091621; }
  [data-map] {
    display: block;
    width: 100%;
    max-height: 640px;
    user-select: none;
    touch-action: pan-y;
    font-variant-numeric: tabular-nums;
    text-anchor: middle;
    font-size: clamp(8px, 18px - 1.7cqi, 13px);
  }
  [data-map].drawing { touch-action: none; cursor: crosshair; }
  .axis, .spec { fill: #8ca5b9; }
  .spec { text-anchor: end; }
  [data-coverage], .ring, polygon, .range-arc { vector-effect: non-scaling-stroke; }
  [data-coverage] { fill: url(#beam); stroke: #55cdb9; stroke-opacity: .55; }
  .ring { fill: none; stroke: #6acbc0; stroke-opacity: .23; }
  .zone { color: #82bbf4; cursor: pointer; }
  .drawing .zone { cursor: inherit; }
  .zone.selected { color: #5fe4c8; cursor: inherit; }
  .zone.exclusion { color: #ff9c91; }
  .zone.invalid { color: #ffc865; }
  polygon { fill: currentColor; fill-opacity: .08; stroke: currentColor; stroke-width: 1.5; }
  .selected polygon, .zone:hover polygon { stroke-width: 2.5; fill-opacity: .17; }
  .exclusion polygon { fill: url(#exclude); fill-opacity: 1; stroke-dasharray: 6 4; }
  .zone-name, .range-label {
    fill: currentColor;
    font-size: 1.2em;
    font-weight: 630;
    paint-order: stroke;
    stroke: #091621;
    stroke-width: 3px;
    stroke-linejoin: round;
  }
  [data-radar], .target, [data-range-target] { pointer-events: none; }
  .target, [data-range-target] { color: #ffce76; }
  .halo { fill: currentColor; fill-opacity: .18; }
  .dot { fill: currentColor; stroke: #ffe7b9; stroke-width: .7; }
  .target text { font-weight: 750; font-size: 10px; fill: #402605; }
  .range-arc { fill: none; stroke: currentColor; stroke-width: 2; stroke-dasharray: 5 3; }
  .handle { cursor: grab; touch-action: none; }
  .handle:active { cursor: grabbing; }
  .vertex { fill: #fff; stroke: #183b48; stroke-width: 1.5; }

  footer { padding: 14px var(--pad); }
  .zone-picker { position: relative; min-width: 0; flex: 1; }
  .zone-picker select {
    appearance: none;
    width: 100%;
    height: 40px;
    padding: 0 34px;
    font-weight: 550;
    background: transparent;
    border-color: var(--line);
    border-radius: 10px;
    text-overflow: ellipsis;
    cursor: pointer;
  }
  .zone-picker option { background: var(--card-background-color, #12202c); }
  .zone-picker::before, .zone-picker .icon { position: absolute; pointer-events: none; }
  .zone-picker::before {
    content: "";
    left: 13px;
    top: 14px;
    width: 9px;
    height: 9px;
    border: 2px solid var(--accent);
    border-radius: 3px;
  }
  .zone-picker.exclusion::before { border: 2px dashed #f08b7e; }
  .zone-picker .icon { top: 11px; right: 9px; color: var(--muted); }
  .tools, .coordinates, .mode-note, .editing p { margin: 0 var(--pad); }
  .tools { flex-wrap: wrap; gap: 0; padding: 6px 0; border-bottom: 1px solid var(--line); }
  .tools button { font-size: 13px; padding: 0 6px; gap: 5px; }
  .tools button:last-child { margin-left: auto; }
  .tools button[aria-expanded=true], .export button, .mode-note button {
    color: var(--accent);
  }
  .editing p, .mode-note { padding-top: 12px; font-size: 13px; line-height: 1.5; }
  .mode-note { flex-wrap: wrap; }
  .mode-note button { border: 1px solid var(--line); }
  .error, .destination { overflow-wrap: anywhere; }
  .destination { width: 100%; margin-top: -12px; font-size: 12px; text-align: left; color: var(--muted); }
  .destination .icon { width: 14px; height: 14px; }
  .coordinates { padding: 10px 0; color: var(--muted); font-size: 12px; border-bottom: 1px solid var(--line); }
  .coordinates:has(#fields:empty) { display: none; }
  .vertices { max-height: 190px; overflow: auto; }
  .vertex-row { display: grid; grid-template-columns: 24px 1fr 1fr 36px; align-items: center; gap: 6px; padding: 3px; }
  .vertex-row input { font-size: 14px; color: var(--primary-text-color, #e7edf4); }
  .vertex-row button { font-size: 20px; }
  .coordinates textarea { display: block; margin: 6px 0; }
  @container (max-width: 450px) {
    .halo { r: 15px; }
    .dot { r: 10px; }
    .target text { font-size: 12px; }
    .vertex { r: 5.5px; }
    .handle circle:first-of-type { r: 16px; }
  }
  @container (max-width: 380px) {
    footer { gap: 4px; }
    button, button.primary { padding: 0 9px; gap: 5px; font-size: 13px; }
    .tools .icon:first-child:not(:only-child), .applied .icon { display: none; }
    .zone-picker select { padding: 0 26px; font-size: 13px; }
    .zone-picker::before { left: 8px; }
    .zone-picker .icon { right: 5px; }
  }
`;

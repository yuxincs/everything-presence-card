export const editorStyles = /* css */ `
  label { display: block; margin-block: var(--ha-space-4); }
  input, select { box-sizing: border-box; width: 100%; font: inherit; padding: var(--ha-space-2); }
  p { color: var(--secondary-text-color); }
`;

export const styles = /* css */ `
  :host { display: block; container-type: inline-size; }
  header, footer, .tools, .mode-note, .export {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ha-space-2);
  }
  h2 { flex: 1; margin: 0; font: inherit; overflow-wrap: anywhere; }
  .card-actions:empty, #signals:empty, small:empty { display: none; }
  .setup, .summary, .state, small { color: var(--secondary-text-color); }
  .setup { margin: 0; }
  .error { color: var(--error-color); overflow-wrap: anywhere; }
  .active, .applied, [data-presence=on] .state { color: var(--primary-text-color); }
  .active::before, [data-presence=on] .state::before {
    content: "●";
    color: var(--state-active-color);
    margin-inline-end: var(--ha-space-1);
  }
  .summary {
    min-inline-size: 11.5em;
    margin-inline-start: auto;
    text-align: end;
    white-space: nowrap;
    font-size: var(--ha-font-size-m);
  }
  button.summary { padding: 0; cursor: pointer; }
  button {
    background: none;
    border: none;
    color: inherit;
    cursor: pointer;
    font: inherit;
    padding: var(--ha-space-2);
  }
  button[data-more] { text-align: start; overflow-wrap: anywhere; }
  #plot { container-type: inline-size; }
  footer.overview button {
    display: inline-flex;
    align-items: center;
    gap: var(--ha-space-2);
    min-height: 40px;
    border-radius: var(--ha-border-radius-pill);
    font-weight: var(--ha-font-weight-medium);
  }
  footer.overview button:hover { background: var(--divider-color); }
  footer.overview svg {
    width: 18px; height: 18px;
    fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round;
  }
  [data-action=zones] { margin-inline-start: auto; color: var(--primary-color); }
  #signals:not([hidden], :empty) {
    display: flex;
    align-items: start;
    gap: var(--ha-space-4);
    margin-top: var(--ha-space-2);
    padding-top: var(--ha-space-2);
    border-top: 1px solid var(--divider-color);
  }
  #signals > div { flex: 1; min-width: 0; }
  #signals button {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    align-content: center;
    width: 100%;
    min-height: 40px;
    column-gap: var(--ha-space-1);
    padding: var(--ha-space-1) 0;
    line-height: 1.35;
  }
  #signals [data-target] { min-height: 44px; }
  #signals > div > * + :is(button, .signal-group), .sources button { border-top: 1px solid var(--divider-color); }
  .signal-group { display: grid; grid-template-columns: 1fr auto; }
  #signals .signal-group button { display: flex; width: auto; }
  .signal-group [data-more] { min-width: 24px; justify-content: end; }
  .signal-group [data-action] { gap: var(--ha-space-2); }
  .signal-group [data-action]::after, footer [data-action=signals]::after {
    content: "";
    width: 0.4em;
    height: 0.4em;
    border: solid var(--secondary-text-color);
    border-width: 0 1.5px 1.5px 0;
    transform: rotate(-45deg);
  }
  .signal-group [aria-expanded=true]::after, footer [data-action=signals]::after { transform: rotate(45deg); }
  footer [data-action=signals][aria-expanded=true]::after { transform: rotate(225deg); }
  .sources { padding-inline-start: var(--ha-space-2); }
  #signals .signal-group:has(small:not(:empty)) button { min-height: 24px; padding-bottom: 0; }
  .signal-group small { padding-bottom: var(--ha-space-1); }
  #signals small { grid-column: 1 / -1; font-variant-numeric: tabular-nums; }
  @container (max-width: 480px) {
    .card-header h2 { font-size: 20px; }
    .summary, #signals button { font-size: var(--ha-font-size-s); }
    .sources { padding-inline-start: var(--ha-space-1); }
    #signals .signal-group { column-gap: var(--ha-space-1); }
    #plot { margin-inline: calc(-1 * var(--ha-space-2)); }
  }
  @container (max-width: 355px) {
    #signals:not([hidden]) { flex-direction: column; gap: 0; }
    #signals > div { width: 100%; }
    .card-header { flex-wrap: wrap; }
    .card-header h2 { flex-basis: auto; }
  }
  .destination { width: 100%; font-size: var(--ha-font-size-s); color: var(--secondary-text-color); }
  footer :is(ha-select, select) { min-width: 0; flex: 1; }
  .applied { display: block; text-align: center; color: var(--success-color); }
  .tools, .mode-note { flex-wrap: wrap; }
  .tools { justify-content: start; gap: 0; }
  .tools > :last-child { margin-inline-start: auto; }
  .point-tools > span { flex: 1; }
  .point-tools [data-action=deselect] { min-width: 36px; }
  @container (max-width: 390px) {
    .point-tools { font-size: var(--ha-font-size-s); }
  }
  .vertices { max-height: 210px; overflow: auto; }
  .vertex-row {
    display: grid;
    grid-template-columns: 2ch minmax(0, 1fr) minmax(0, 1fr) 40px 40px;
    align-items: center;
    gap: var(--ha-space-2);
    padding-block: var(--ha-space-1);
  }
  [data-coordinate] { min-width: 0; }
  textarea { display: block; box-sizing: border-box; width: 100%; resize: vertical; }

  /* Native HTML controls for hosts without the corresponding HA elements. */
  input, select { font: inherit; padding: var(--ha-space-2); }
  button[appearance] { color: var(--primary-color); border-radius: var(--ha-border-radius-pill); }
  button[appearance=accent] { background: var(--primary-color); color: var(--text-primary-color); padding-inline: var(--ha-space-4); }
  button:disabled { cursor: default; opacity: .5; }

  [data-map] {
    display: block;
    width: 100%;
    max-height: 640px;
    user-select: none;
    touch-action: pan-y;
    font-variant-numeric: tabular-nums;
    text-anchor: middle;
    font-size: clamp(7px, 18px - 1.6cqi, 16px);
  }
  [data-map].overview { max-width: 740px; margin-inline: auto; }
  [data-map].drawing { touch-action: none; cursor: crosshair; }
  [data-map].edit { touch-action: none; }
  .edit [data-selected-zone] { cursor: move; }
  .edit .selected .zone-name { pointer-events: none; }
  .axis, .spec { fill: var(--secondary-text-color); }
  .spec { text-anchor: end; }
  [data-coverage], .ring, polygon, .range-arc { vector-effect: non-scaling-stroke; }
  [data-coverage], .ring { stroke: var(--primary-color); }
  [data-coverage] { fill: url(#shade); stroke-opacity: .75; pointer-events: visibleStroke; }
  .ring { fill: none; stroke-opacity: .3; }
  [data-radar] { color: var(--primary-color); }
  .zone { color: var(--success-color); cursor: pointer; }
  .drawing .zone, .zone.selected { cursor: inherit; }
  .zone.exclusion { color: var(--error-color); }
  .zone.entry { color: var(--purple-color, #a36bdb); }
  .zone.invalid { color: var(--warning-color); }
  polygon { fill: currentColor; fill-opacity: .08; stroke: currentColor; stroke-width: 1.5; stroke-linejoin: round; }
  .overview .zone:not([data-occupied]) polygon { stroke-dasharray: 5 3; stroke-opacity: .75; }
  .overview .detection:not([data-occupied]) { color: var(--secondary-text-color); }
  .overview .zone:not([data-occupied]) .zone-name { fill: currentColor; }
  .overview .zone[data-occupied] { color: color-mix(in srgb, var(--success-color) 75%, var(--primary-text-color)); }
  .selected polygon, .zone:hover polygon { stroke-width: 2.5; fill-opacity: .17; }
  .zone[data-occupied] polygon { fill-opacity: .24; }
  .zone[data-occupied] .zone-name { font-weight: var(--ha-font-weight-bold); }
  .exclusion polygon { fill: url(#exclude); fill-opacity: 1; stroke-dasharray: 6 4; }
  .zone-name, .range-label {
    fill: var(--primary-text-color);
    font-size: 1.1em;
    font-weight: var(--ha-font-weight-medium);
    paint-order: stroke;
    stroke: var(--card-background-color);
    stroke-width: 2;
    stroke-linejoin: round;
  }
  [data-radar], .target, [data-range-target], [data-trail] { pointer-events: none; }
  .view:not(:has(.selected)) .target { pointer-events: auto; cursor: pointer; }
  [data-trail] { fill: none; stroke: var(--state-active-color); stroke-linecap: round; stroke-width: 2.5; }
  [data-trail] path { animation: trail-fade linear forwards; }
  @keyframes trail-fade { from { opacity: .6; } to { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { [data-trail] { display: none; } }
  .target, [data-range-target] { color: var(--state-active-color); }
  .halo { fill: currentColor; fill-opacity: .22; }
  .dot { fill: currentColor; }
  .target text { font-weight: var(--ha-font-weight-bold); font-size: 10px; fill: var(--text-light-primary-color); }
  .range-arc { fill: none; stroke: currentColor; stroke-width: 2; stroke-dasharray: 5 3; }
  .handle { cursor: grab; touch-action: none; }
  .handle.insert { cursor: copy; color: var(--primary-color); }
  .handle:active { cursor: grabbing; }
  .vertex { fill: var(--card-background-color); stroke: var(--primary-text-color); stroke-width: 1.5; }
  .picked .vertex { fill: var(--primary-color); stroke: var(--text-primary-color); stroke-width: 2; }
  .picked circle:first-of-type { fill: var(--primary-color); fill-opacity: .28; }
  .insert-edge { stroke: var(--primary-color); stroke-width: 4; }
  .edit:has(.insert-edge), .edit:has(.insert-edge) * { cursor: crosshair; }
  .edit .zone:not(.selected), .edit .target { opacity: .5; }
  .edit .insert .vertex { stroke: var(--primary-color); }

  @container (max-width: 450px) {
    .halo { r: 15px; }
    .dot { r: 10px; }
    .target text { font-size: 12px; }
    .vertex { r: 5.5px; }
    .handle:not(.insert) circle:first-of-type { r: 14px; }
  }
  @container (max-width: 520px) {
    .zone-name .long { display: none; }
  }
  @container (max-width: 300px) {
    .halo { r: 19px; }
    .dot { r: 12.5px; }
    .target text { font-size: 16px; }
    .vertex { r: 7px; }
    .handle circle:first-of-type { r: 20px; }
  }
`;

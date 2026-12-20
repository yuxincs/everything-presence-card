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
  .summary { white-space: nowrap; font-size: var(--ha-font-size-m); }
  button {
    background: none;
    border: none;
    color: inherit;
    cursor: pointer;
    font: inherit;
    padding: var(--ha-space-2);
  }
  button[data-more] { text-align: start; overflow-wrap: anywhere; }
  #overview { display: flex; align-items: center; gap: var(--ha-space-4); }
  #plot { flex: 1; min-width: 0; container-type: inline-size; }
  #signals { flex: 0 0 clamp(188px, 27cqi, 216px); }
  #signals button {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    align-content: center;
    width: 100%;
    min-height: 32px;
    padding: var(--ha-space-1) 0;
    line-height: 1.35;
  }
  #signals [data-target] { min-height: 44px; }
  #signals > * + :is(button, .signal-group), .sources button { border-top: 1px solid var(--divider-color); }
  .signal-group { display: grid; grid-template-columns: 1fr auto; }
  #signals .signal-group button { display: flex; width: auto; }
  .signal-group [data-more] { min-width: 24px; justify-content: end; }
  .signal-group [data-action] { gap: var(--ha-space-2); }
  .signal-group [data-action]::after {
    content: "";
    width: 0.4em;
    height: 0.4em;
    border: solid var(--secondary-text-color);
    border-width: 0 1.5px 1.5px 0;
    transform: rotate(-45deg);
  }
  .signal-group [aria-expanded=true]::after { transform: rotate(45deg); }
  .sources { padding-inline-start: var(--ha-space-2); }
  #signals .signal-group:has(small:not(:empty)) button { min-height: 24px; padding-bottom: 0; }
  .signal-group small { padding-bottom: var(--ha-space-1); }
  #signals small { grid-column: 1 / -1; font-variant-numeric: tabular-nums; }
  @container (max-width: 580px) {
    #overview { gap: var(--ha-space-2); }
    #overview:has([data-map]:is(.edit, .drawing)) #signals { display: none; }
    #signals { flex-basis: clamp(108px, 26cqi, 124px); }
    #signals button { min-height: 26px; font-size: var(--ha-font-size-s); padding-block: 2px; }
    #signals [data-target] { min-height: 38px; }
    #signals .state { grid-column: 1 / -1; }
    #signals :is([data-presence=on], [data-presence=off]) .state {
      grid-column: 2;
      font-size: 0;
    }
    .state::before { font-size: var(--ha-font-size-m); margin: 0; }
    [data-presence=off] .state::before { content: "○"; }
  }
  .destination { width: 100%; font-size: var(--ha-font-size-s); color: var(--secondary-text-color); }
  footer :is(ha-select, select) { min-width: 0; flex: 1; }
  .tools, .mode-note { flex-wrap: wrap; }
  .tools { justify-content: start; gap: 0; }
  .tools > :last-child { margin-inline-start: auto; }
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
    font-size: clamp(8px, 22px - 2.5cqi, 16px);
  }
  [data-map].drawing { touch-action: none; cursor: crosshair; }
  [data-map].edit { touch-action: none; }
  .edit [data-selected-zone] { cursor: move; }
  .edit .selected .zone-name { pointer-events: none; }
  .axis, .spec { fill: var(--secondary-text-color); }
  .spec { text-anchor: end; }
  [data-coverage], .ring, polygon, .range-arc { vector-effect: non-scaling-stroke; }
  [data-coverage], .ring { stroke: var(--primary-color); }
  [data-coverage] { fill: var(--primary-color); fill-opacity: .1; stroke-opacity: .65; pointer-events: visibleStroke; }
  .ring { fill: none; stroke-opacity: .3; }
  [data-radar] { color: var(--primary-color); }
  .zone { color: var(--success-color); cursor: pointer; }
  .drawing .zone, .zone.selected { cursor: inherit; }
  .zone.exclusion { color: var(--error-color); }
  .zone.entry { color: var(--purple-color, #a36bdb); }
  .zone.invalid { color: var(--warning-color); }
  polygon { fill: currentColor; fill-opacity: .08; stroke: currentColor; stroke-width: 1.5; }
  .selected polygon, .zone:hover polygon { stroke-width: 2.5; fill-opacity: .17; }
  .zone[data-occupied] polygon { fill-opacity: .32; }
  .zone[data-occupied] .zone-name { font-weight: var(--ha-font-weight-bold); }
  .exclusion polygon { fill: url(#exclude); fill-opacity: 1; stroke-dasharray: 6 4; }
  .zone-name, .range-label {
    fill: var(--primary-text-color);
    font-size: 1.2em;
    font-weight: var(--ha-font-weight-medium);
  }
  [data-radar], .target, [data-range-target], [data-trail] { pointer-events: none; }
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

  @container (max-width: 450px) {
    .halo { r: 15px; }
    .dot { r: 10px; }
    .target text { font-size: 12px; }
    .vertex { r: 5.5px; }
    .handle:not(.insert) circle:first-of-type { r: 14px; }
  }
  @container (max-width: 380px) {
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

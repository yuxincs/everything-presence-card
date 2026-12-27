import { esc, updateHTML, updateText } from "./dom.ts";
import type { radarPlot } from "./radar.ts";
import type { Entities, Signal } from "./readings.ts";

const presenceLabels: Record<string, string> = {
  on: "Detected",
  off: "Clear",
  unknown: "Unknown",
  unavailable: "Unavailable",
  disabled: "Disabled",
};

// A target can switch between an active sensor and its X/Y sensors.
export function detailId(signal: Signal) {
  return "slot" in signal && typeof signal.slot === "number"
    ? `target-${signal.slot}`
    : "occupancy";
}

export function signalSummary(
  { groups, occupied }: Entities,
  count: number,
  zonesOpen: boolean,
  signalsOpen: boolean,
) {
  if (!groups.length && !count) return "";
  // A hidden source can still report presence when its parent is clear.
  const has = (state: string) =>
    groups.some((group) =>
      group.some((s) => s.state === state || s.sources?.some((source) => source.state === state)),
    );
  const on = count > 0 || has("on");
  let label: string;
  if (count)
    label = `${occupied ? "Occupied · " : ""}${count} ${count === 1 ? "target" : "targets"}`;
  else if (on) label = occupied ? "Occupied" : "Detected";
  else label = has("off") ? "Clear" : "Unavailable";
  const summary = `class="summary ${on ? "active" : ""}" aria-live="polite"`;
  return zonesOpen
    ? `<span ${summary}>${label}</span>`
    : `<button ${summary} data-action="signals" aria-controls="signals" aria-expanded="${signalsOpen}">${label}</button>`;
}

export function renderSignals(
  panel: HTMLElement,
  groups: Signal[][],
  targets: ReturnType<typeof radarPlot>["targets"],
  expanded: ReadonlySet<string>,
) {
  // Collect only the rows we render, in the same order as their buttons.
  const readings: Signal[] = [];
  function signalRow(signal: Signal): string {
    readings.push(signal);
    const { entity, name, shortName, sources } = signal;
    const label = esc(shortName ?? name);
    const group = !!sources?.length;
    const reading = `<button data-more="${esc(entity)}" aria-label="${esc(name)}">
    ${group ? "" : `<span>${label}</span>`}<span class="state"></span>${group ? "" : "<small></small>"}
  </button>`;
    if (!group) return reading;
    const id = detailId(signal);
    const open = expanded.has(id);
    return `<div class="signal-group">
    <button data-action="sources" aria-controls="${id}" aria-expanded="${open}"
      aria-label="${label} details">${label}</button>
    ${reading}<small></small>
  </div><div id="${id}" class="sources" ${open ? "" : "hidden"}>${open ? sources.map(signalRow).join("") : ""}</div>`;
  }

  const html = groups.map((group) => `<div>${group.map(signalRow).join("")}</div>`).join("");
  updateHTML(panel, html);
  const buttons = panel.querySelectorAll<HTMLButtonElement>("[data-more]");
  buttons.forEach((button, index) => {
    const signal = readings[index];
    if (!signal) return;
    const { entity, name, state } = signal;
    const target = targets.find((t) => t.entity === entity);
    const status = signal.measurement ?? presenceLabels[state] ?? "Unknown";
    const detail = state === "on" ? (target?.detail ?? signal.detail ?? "") : "";
    const row = button.closest(".signal-group") ?? button;
    row.toggleAttribute("data-target", !!target);
    const description = detail ? `${status} · ${detail}` : status;
    if (button.dataset.presence === state && button.ariaDescription === description) return;
    if (button.dataset.presence !== state || signal.measurement !== undefined) {
      button.dataset.presence = state;
      button.title = `${name} · ${status}`;
      updateText(button.querySelector(".state")!, status);
    }
    updateText(row.querySelector("small")!, detail);
    button.ariaDescription = description;
  });
}

import type { EntityState, ServiceCall } from "./types.ts";

export function available(state: EntityState | undefined): boolean {
  return !!state && state.state !== "unknown" && state.state !== "unavailable";
}

export function unitScale(state: EntityState | undefined) {
  switch (state?.attributes.unit_of_measurement) {
    case "m":
      return 1;
    case "cm":
      return 0.01;
    case "mm":
      return 0.001;
    case "in":
      return 0.0254;
    case "ft":
      return 0.3048;
    default:
      return undefined;
  }
}

export function reading(state: EntityState | undefined, scale = 1) {
  if (!state || !available(state) || !state.state.trim()) return undefined;
  const n = Number(state.state);
  return Number.isFinite(n) ? n * scale : undefined;
}

export function metres(state: EntityState | undefined) {
  const scale = unitScale(state);
  return scale && reading(state, scale);
}

export function settingService(
  id: string,
  value: string | number | undefined,
  state: EntityState | undefined,
  options: { initializeText?: boolean } = {},
): ServiceCall {
  const [d] = id.split(".");
  if (!state) throw new Error("Entity is unavailable.");
  const canInitialize =
    state.state === "unknown" &&
    (d === "button" || d === "input_button" || (options.initializeText && d === "text"));
  if (!available(state) && !canInitialize) throw new Error("Entity is unavailable.");

  if (d === "number" || d === "input_number") {
    const n = Number(value),
      { min, max, step } = state.attributes;
    if (
      String(value).trim() === "" ||
      !Number.isFinite(n) ||
      (min != null && n < min) ||
      (max != null && n > max)
    )
      throw new Error("Value is outside the allowed range.");
    if (
      step !== undefined &&
      step > 0 &&
      Math.abs((n - (min ?? 0)) / step - Math.round((n - (min ?? 0)) / step)) > 1e-6
    )
      throw new Error(`Use increments of ${step}.`);
    return [d, "set_value", { entity_id: id, value: n }];
  }
  if (d === "select" || d === "input_select") {
    if (typeof value !== "string" || !state.attributes.options?.includes(value))
      throw new Error("Choose an available option.");
    return [d, "select_option", { entity_id: id, option: value }];
  }
  if (d === "switch" || d === "light")
    return [d, state.state === "on" ? "turn_off" : "turn_on", { entity_id: id }];
  if (d === "button" || d === "input_button") return [d, "press", { entity_id: id }];
  if (d === "text" || d === "input_text") {
    const text = String(value),
      { min = 0, max = 255, pattern } = state.attributes;
    if (
      text.length < min ||
      text.length > max ||
      (pattern && !new RegExp(`^(?:${pattern})$`).test(text))
    )
      throw new Error("Text does not meet this entity's length or pattern constraints.");
    return [d, "set_value", { entity_id: id, value: text }];
  }
  throw new Error("This entity is read-only. Use its more-info dialog for additional actions.");
}

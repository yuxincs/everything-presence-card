const entities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function esc(value: string | undefined): string {
  return (value ?? "").replace(/[&<>"']/g, (match: string) => entities[match] ?? match);
}

export function errorMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return String(error);
}

// Dashboard components load on demand. Keep ordinary controls usable before they load.
export function action(
  name: string,
  label: string,
  {
    primary,
    disabled,
    expanded,
  }: { primary?: boolean; disabled?: boolean; expanded?: boolean } = {},
) {
  const tag = customElements.get("ha-button") ? "ha-button" : "button";
  const toggle = expanded === undefined ? "" : `aria-expanded="${expanded}"`;
  return `<${tag} data-action="${name}" appearance="${primary ? "accent" : "plain"}"
    ${toggle} ${disabled ? "disabled" : ""}>${label}</${tag}>`;
}

export function iconButton(icon: string, label: string, attributes: string) {
  if (customElements.get("ha-icon-button") && customElements.get("ha-icon"))
    return `<ha-icon-button label="${label}" ${attributes}><ha-icon icon="mdi:${icon}"></ha-icon></ha-icon-button>`;
  return `<button aria-label="${label}" ${attributes}>${icon === "undo" ? "↶" : "×"}</button>`;
}

export function coordinateValue(field: Element) {
  if (!("value" in field)) return NaN;
  const { value } = field;
  if (typeof value === "number") return value;
  return typeof value === "string" && value.trim() ? Number(value) : NaN;
}

// Home Assistant's fireEvent also adds detail to plain Event instances.
export function eventValue(event: Event): unknown {
  if (!("detail" in event)) return undefined;
  const { detail } = event;
  return detail && typeof detail === "object" && "value" in detail ? detail.value : undefined;
}

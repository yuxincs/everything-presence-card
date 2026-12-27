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
    pressed,
  }: { primary?: boolean; disabled?: boolean; expanded?: boolean; pressed?: boolean } = {},
) {
  const tag = customElements.get("ha-button") ? "ha-button" : "button";
  const toggle = expanded === undefined ? "" : `aria-expanded="${expanded}"`;
  const state = pressed === undefined ? "" : `aria-pressed="${pressed}"`;
  return `<${tag} data-action="${name}" appearance="${primary ? "accent" : "plain"}"
    ${toggle} ${state} ${disabled ? "disabled" : ""}>${label}</${tag}>`;
}

export function iconButton(icon: string, label: string, attributes: string) {
  if (customElements.get("ha-icon-button") && customElements.get("ha-icon"))
    return `<ha-icon-button label="${label}" ${attributes}><ha-icon icon="mdi:${icon}"></ha-icon></ha-icon-button>`;
  const symbol = icon === "undo" ? "↶" : icon === "plus" ? "+" : "×";
  return `<button aria-label="${label}" ${attributes}>${symbol}</button>`;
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

// Cache by element so replacing a parent also invalidates its nested layers.
const rendered = new WeakMap<Element, string>();

export function updateHTML(element: Element, html: string) {
  if (rendered.get(element) === html) return;
  element.innerHTML = html;
  rendered.set(element, html);
  return element;
}

export function invalidate(element: Element) {
  rendered.delete(element);
}

export function updateText(element: Element, value: string) {
  if (element.textContent !== value) element.textContent = value;
}

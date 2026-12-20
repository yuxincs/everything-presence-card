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

export function eventValue(event: Event): unknown {
  if (!("detail" in event)) return undefined;
  const { detail } = event;
  return detail && typeof detail === "object" && "value" in detail ? detail.value : undefined;
}

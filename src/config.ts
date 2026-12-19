export function defaultTitle(prefix: string) {
  return prefix
    ? prefix.replaceAll("_", " ").replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
    : "Everything Presence";
}

// Only the title and prefix affect the card. Home Assistant may pass other
// dashboard metadata alongside them.
export function normalizeConfig(config: unknown) {
  if (!config || typeof config !== "object" || Array.isArray(config))
    throw new Error("Card configuration must be an object.");
  const title = "title" in config ? config.title : undefined;
  const prefix = "entity_prefix" in config ? config.entity_prefix : undefined;
  if (title !== undefined && typeof title !== "string") throw new Error("Title must be a string.");
  if (prefix !== undefined && (typeof prefix !== "string" || !/^[a-z0-9_]*$/.test(prefix)))
    throw new Error("Use only lowercase letters, digits and underscores for the entity prefix.");
  const entity_prefix = prefix ?? "";
  return { title: title?.trim() || defaultTitle(entity_prefix), entity_prefix };
}

export function defaultTitle(prefix: string) {
  return prefix
    ? prefix.replaceAll("_", " ").replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
    : "Everything Presence";
}

// Home Assistant may pass layout and visibility metadata alongside the card settings.
export function normalizeConfig(config: unknown) {
  if (!config || typeof config !== "object" || Array.isArray(config))
    throw new Error("Card configuration must be an object.");
  const title = "title" in config ? config.title : undefined;
  const device = "device_id" in config ? config.device_id : undefined;
  const prefix = "entity_prefix" in config ? config.entity_prefix : undefined;
  if (title !== undefined && typeof title !== "string") throw new Error("Title must be a string.");
  if (device !== undefined && typeof device !== "string")
    throw new Error("Device ID must be a string.");
  if (prefix !== undefined && (typeof prefix !== "string" || !/^[a-z0-9_]*$/.test(prefix)))
    throw new Error("Use only lowercase letters, digits and underscores for the entity prefix.");
  const device_id = device?.trim() ?? "";
  const entity_prefix = device_id ? "" : (prefix ?? "");
  const resolvedTitle = title?.trim() || (device_id ? "" : defaultTitle(entity_prefix));
  return { title: resolvedTitle, device_id, entity_prefix };
}

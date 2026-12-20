import type { States } from "../src/types.ts";
import pro from "./testdata/pro.json" with { type: "json" };

const { device_info, ...domains } = pro.data.storage_data;
export const proName = device_info.project_name.split(".").at(-1) ?? "Everything Presence Pro";

// ESPHome diagnostics contain entity definitions. HA supplies the live values separately.
export function proStates(readings: Record<string, string>) {
  const states: States = {};
  for (const [domain, entries] of Object.entries(domains)) {
    for (const entry of entries) {
      const state = readings[entry.object_id];
      if (state === undefined) continue;
      states[`${domain}.everything_presence_pro_${entry.object_id}`] = {
        state,
        attributes: {
          friendly_name: `${proName} ${entry.name}`,
          ...("options" in entry && { options: entry.options }),
          ...("unit_of_measurement" in entry && { unit_of_measurement: entry.unit_of_measurement }),
          ...("min_value" in entry && {
            min: entry.min_value,
            max: entry.max_value,
            step: entry.step,
          }),
          ...("min_length" in entry && { min: entry.min_length, max: entry.max_length }),
        },
      };
    }
  }
  return states;
}

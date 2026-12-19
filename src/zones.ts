import type { Entities } from "./discovery.ts";
import { errorMessage } from "./dom.ts";
import {
  encodePolygon,
  polygonAvailable,
  polygonFormat,
  polygonLimit,
  reportedPolygon,
  validatePolygon,
} from "./geometry.ts";
import { settingService } from "./home-assistant.ts";
import type { Bounds, Point, ServiceCall, States, Zone } from "./types.ts";

// A draft exists only while a zone has local edits. Retain the original device
// value for conflict detection until Home Assistant confirms the write.
export interface Draft {
  points: Point[];
  source: string | undefined;
  awaiting?: string;
}

export function assignSlots(
  zones: Zone[],
  slots: Entities["slots"],
  states: States,
  drafts: Map<Zone, Draft>,
) {
  const claimed = new Set(zones.map((zone) => zone.entity));
  for (const zone of zones) {
    if (zone.entity || zone.format === "json") continue;
    const slot = slots.find(({ entity, type }) => {
      const value = states[entity]?.state.trim();
      return type === zone.type && !claimed.has(entity) && (value === "" || value === "unknown");
    });
    if (!slot) continue;

    zone.entity = slot.entity;
    zone.format = "native";
    claimed.add(slot.entity);
    const source = states[slot.entity]?.state;
    const draft = drafts.get(zone);
    if (draft) draft.source = source;
    else if (zone.points?.length) drafts.set(zone, { points: zone.points, source });
  }
  for (const slot of slots) {
    if (!claimed.has(slot.entity)) zones.push({ ...slot, max_vertices: polygonLimit(slot) });
  }
}

export function syncZone(zone: Zone, states: States, drafts: Map<Zone, Draft>) {
  const state = zone.entity ? states[zone.entity] : undefined;
  let draft = drafts.get(zone);
  if (draft?.awaiting !== undefined && draft.awaiting === state?.state) {
    drafts.delete(zone);
    draft = undefined;
  }

  let points = zone.points ?? [];
  let loadError = "";
  if (state && polygonAvailable(zone, state)) {
    try {
      points = reportedPolygon(zone, state);
    } catch {
      loadError =
        polygonFormat(zone) === "json"
          ? "The polygon entity is not a JSON array of [x, y] vertices. Check its firmware format before writing."
          : "The polygon entity is not a native x:y;x:y string in millimetres.";
    }
  }
  return { zone, state, draft, points: draft?.points ?? points, loadError };
}

export type ZoneView = ReturnType<typeof syncZone>;

interface WritePlan {
  error?: string;
  write?: { call: ServiceCall; value: string };
}

// The button and the actual service call must use the same rules. A clean
// or unconfirmed draft disables writing without displaying a failure.
function planWrite(view: ZoneView, shapeError: string | null, modeOff: boolean): WritePlan {
  const { zone, state, draft, points, loadError } = view;
  const id = zone.entity;
  if (loadError) return { error: loadError };
  if (!id)
    return {
      error:
        "No device polygon slot mapped. Enable the device's Polygon Zone/Exclusion text entities and check the entity prefix, or set this zone's entity and format in the card editor.",
    };
  if (!state)
    return {
      error: `Polygon entity ${id} is not in Home Assistant's loaded states. Check the zone's entity mapping in the card editor; disabled entities are not loaded.`,
    };
  if (state.state === "unavailable")
    return {
      error: `Polygon entity ${id} exists, but Home Assistant reports unavailable. Open its entity details to check its connection.`,
    };
  if (!polygonAvailable(zone, state))
    return { error: `Polygon entity ${id} exists, but its state is ${state.state}.` };
  if (draft && draft.source !== state.state)
    return {
      error:
        "The device polygon changed while you were editing. Export your draft or reload before writing.",
    };
  if (shapeError) return !draft && !points.length ? {} : { error: shapeError };

  try {
    const format = polygonFormat(zone);
    const value = encodePolygon(points, format);
    const call = settingService(id, value, state, { initializeText: format === "native" });
    if (modeOff)
      return {
        error:
          "Enable polygon mode before writing. This switches the device from rectangular to polygon zones.",
      };
    if (!draft || draft.awaiting !== undefined) return {};
    return { write: { call, value } };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export function zoneControls(
  view: ZoneView,
  bounds: Bounds,
  switchId: string | undefined,
  states: States,
) {
  const mode = polygonFormat(view.zone) === "native" ? switchId : undefined;
  const enable = mode && states[mode]?.state !== "on" ? mode : undefined;
  const limit = polygonLimit(view.zone);
  const shapeError = validatePolygon(view.points, bounds, limit);
  return { enable, limit, invalid: !!shapeError, ...planWrite(view, shapeError, !!enable) };
}

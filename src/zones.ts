import { errorMessage } from "./dom.ts";
import { decodePolygon, encodePolygon, NATIVE_LIMIT, validatePolygon } from "./geometry.ts";
import { settingService } from "./home-assistant.ts";
import type { Bounds, Point, ServiceCall, States, Zone } from "./types.ts";

// A draft belongs to one device slot until Home Assistant confirms the write.
export interface Draft {
  points: Point[];
  source: string | undefined;
  mode?: "edit" | "draw" | "rectangle";
  clear: boolean;
  awaiting?: string;
}

export function syncZone(zone: Zone, states: States, drafts: Map<string, Draft>) {
  const state = states[zone.entity];
  let draft = drafts.get(zone.entity);
  if (draft?.awaiting !== undefined && draft.awaiting === state?.state) {
    drafts.delete(zone.entity);
    draft = undefined;
  } else if (
    draft?.awaiting !== undefined &&
    state &&
    state.state !== draft.source &&
    state.state !== "unavailable"
  ) {
    // Another write won. Keep the local coordinates available for export.
    delete draft.awaiting;
  }

  let points: Point[] = [];
  let loadError = "";
  if (!state || state.state === "unavailable") {
    loadError = `Polygon entity ${zone.entity} is ${state ? "unavailable" : "missing"}.`;
  } else if (state.state !== "unknown") {
    // An uninitialized firmware slot can report "unknown" until its first write.
    try {
      points = decodePolygon(state.state, "native");
    } catch {
      loadError = "The device returned invalid polygon coordinates.";
    }
  }
  return { zone, state, draft, reported: points, points: draft?.points ?? points, loadError };
}

export type ZoneView = ReturnType<typeof syncZone>;

interface WritePlan {
  error?: string;
  write?: { call: ServiceCall; value: string };
}

function planWrite(view: ZoneView, shapeError: string | null, modeOff: boolean): WritePlan {
  const { zone, state, draft, points, loadError } = view;
  if (loadError) return { error: loadError };
  if (draft && draft.source !== state?.state)
    return {
      error: draft.clear
        ? "This zone changed before deletion. Reload the zone."
        : "This zone changed while you were editing. Export your draft or reload the zone.",
    };
  if (shapeError) return !draft && !points.length ? {} : { error: shapeError };
  if (!draft || draft.awaiting !== undefined || modeOff) return {};
  try {
    const value = draft.clear && !points.length ? "" : encodePolygon(points, "native");
    const call = settingService(zone.entity, value, state, { initializeText: true });
    return { write: { call, value } };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export function zoneControls(
  view: ZoneView,
  bounds: Bounds,
  mode: string | undefined,
  states: States,
) {
  const enable = mode && states[mode]?.state !== "on" ? mode : undefined;
  // The firmware clears a slot with empty text. An unfinished redraw must never clear it.
  const clearing = view.draft?.clear && !view.points.length && view.reported.length > 0;
  const shapeError = clearing ? null : validatePolygon(view.points, bounds, NATIVE_LIMIT);
  return { enable, shapeError, ...planWrite(view, shapeError, !!enable) };
}

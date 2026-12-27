import {
  MAP_PADDING,
  NATIVE_LIMIT,
  SNAP_STEP,
  mapProjection,
  moveZone,
  rectangle,
} from "./geometry.ts";
import { handles, vertices, type MapMode } from "./radar.ts";
import type { Bounds, Point, PointSelection } from "./types.ts";

export interface Gesture {
  pointer: number;
  points: Point[] | undefined;
  selection: PointSelection | undefined;
  move(event: PointerEvent): void;
}

// Hold the projection and the initial shape fixed until this pointer is released.
export function beginGesture(
  event: PointerEvent,
  mode: Exclude<MapMode, "view">,
  points: Point[],
  bounds: Bounds,
  snap: boolean,
  selection?: PointSelection,
): Gesture | undefined {
  const target = event.target;
  if (!(target instanceof SVGElement) || event.button !== 0 || !event.isPrimary) return;
  const svg = target.closest<SVGSVGElement>("svg[data-map]");
  const matrix = svg?.getScreenCTM()?.inverse();
  if (!svg || !matrix) return;
  const projection = mapProjection(bounds);
  const step = snap ? SNAP_STEP : 0.01;
  const clamp = (n: number, min: number, max: number) =>
    Number(Math.max(min, Math.min(max, Math.round(n / step) * step)).toFixed(2));
  const project = (e: PointerEvent) => new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix);
  const toMetres = ({ x, y }: DOMPoint): Point => [
    clamp(bounds.x_min + (x - MAP_PADDING) / projection.scale, bounds.x_min, bounds.x_max),
    clamp(bounds.y_max - (y - MAP_PADDING) / projection.scale, bounds.y_min, bounds.y_max),
  ];
  const hit = project(event);
  const start = toMetres(hit);
  const handle = target.closest<SVGGElement>(".handle")?.dataset;
  let tap: Point[] | undefined;
  let pick: PointSelection | undefined;
  let drag: (end: Point) => Point[];
  if (mode === "edit" && selection?.kind === "edge") {
    if (!points[selection.index] || points.length >= NATIVE_LIMIT) return;
    drag = (end) => points.toSpliced(selection.index + 1, 0, end);
    tap = drag(start);
  } else if (mode === "rectangle") {
    const corner = points[0] ?? start;
    drag = (end) => rectangle(corner, end);
    tap = drag(start);
  } else if (handle?.vertex !== undefined) {
    // Neighbouring touch areas can overlap on short edges. Pick the closest
    // corner before applying grid snapping to the drag destination.
    const distances = points.map(([x, y]) =>
      Math.hypot(projection.sx(x) - hit.x, projection.sy(y) - hit.y),
    );
    const index = distances.indexOf(Math.min(...distances));
    if (mode === "edit" && !(selection?.kind === "vertex" && selection.index === index))
      pick = { kind: "vertex", index };
    drag = (end) => points.with(index, end);
  } else if (mode === "draw" && points.length < NATIVE_LIMIT) {
    drag = (end) => [...points, end];
    tap = drag(start);
  } else if (handle?.insert !== undefined && points.length < NATIVE_LIMIT) {
    const index = Number(handle.insert);
    // Tapping selects the edge. Only a drag or the next tap places a point.
    pick = { kind: "edge", index };
    drag = (end) => points.toSpliced(index + 1, 0, end);
  } else if (mode === "edit" && target.matches("[data-selected-zone]")) {
    drag = (end) => moveZone(points, start, end, bounds);
  } else return;

  svg.setPointerCapture(event.pointerId);
  event.preventDefault();
  const shape = svg.querySelector("[data-selected-zone]");
  const corners = svg.querySelector("[data-handles]");
  let last: Point | undefined;
  return {
    pointer: event.pointerId,
    points: tap,
    selection: pick,
    move(e) {
      if (this.pointer !== e.pointerId) return;
      // A tap on a touch screen often includes a few pixels of motion.
      if (!last && Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) < 4) return;
      const end = toMetres(project(e));
      if (last?.[0] === end[0] && last[1] === end[1]) return;
      last = end;
      this.points = drag(end);
      if (e.type === "pointerup") return;
      // Keep the captured SVG in place. Only the draft changes under the pointer.
      shape?.setAttribute("points", vertices(this.points, projection));
      if (corners) corners.innerHTML = handles(this.points, projection, false);
    },
  };
}

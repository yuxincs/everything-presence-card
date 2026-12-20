import type { Bounds, Point, PolygonFormat, Radar, ZoneType } from "./types.ts";

const EPS = 1e-8;
export const NATIVE_LIMIT = 20;
const JSON_LIMIT = 256;

// Match the full device prefix so e.g. "office" cannot claim "office_desk".
export const polygonEntityPattern =
  /^text\.(?:([a-z0-9_]+?)_)?(?:(?:ld2450|tracking)_)?(?:poly|polygon)_(zone_[1-4]|exclusion_[12]|entry_[12])$/;

export function nativePolygonSlot(
  entity?: string,
  prefix?: string,
): { type: ZoneType; slot: number } | null {
  const match = polygonEntityPattern.exec(entity ?? "");
  const suffix = match?.[2];
  if (!suffix || (prefix !== undefined && match?.[1] !== prefix)) return null;
  return {
    type: suffix.startsWith("entry")
      ? "entry"
      : suffix.startsWith("exclusion")
        ? "exclusion"
        : "detection",
    slot: Number(suffix.at(-1)),
  };
}

function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

export function isPoint(value: unknown): value is Point {
  return (
    isArray(value) && value.length === 2 && Number.isFinite(value[0]) && Number.isFinite(value[1])
  );
}

export function parsePolygon(value: string): Point[] {
  const points: unknown = JSON.parse(value);
  if (!isArray(points) || !points.every(isPoint))
    throw new Error("Expected a JSON array of [x, y] vertices.");
  return points;
}

function nativeCoordinate(value: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < -2147483648 || n > 2147483647)
    throw new Error("Native polygon coordinate exceeds the integer range.");
  return n / 1000;
}

export function decodePolygon(value: string, format: PolygonFormat = "json"): Point[] {
  if (format === "json") return parsePolygon(value);
  if (format !== "native") throw new Error("Unsupported polygon format.");
  const text = String(value).trim();
  if (!text) return [];
  if (!/^[+-]?\d+:[+-]?\d+(?:;[+-]?\d+:[+-]?\d+)*;?$/.test(text))
    throw new Error("Expected native x:y;x:y polygon coordinates in millimetres.");
  return text
    .replace(/;$/, "")
    .split(";")
    .map((vertex) => {
      const separator = vertex.indexOf(":");
      return [
        nativeCoordinate(vertex.slice(0, separator)),
        nativeCoordinate(vertex.slice(separator + 1)),
      ];
    });
}

export function encodePolygon(points: Point[], format: PolygonFormat = "json"): string {
  const error = validatePolygon(points, undefined, format === "native" ? NATIVE_LIMIT : JSON_LIMIT);
  if (error) throw new Error(error);
  if (format === "json") return JSON.stringify(points);
  if (format !== "native") throw new Error("Unsupported polygon format.");
  const value = points.map((p) => p.map((v) => Math.round(v * 1000)).join(":")).join(";");
  const quantized = decodePolygon(value, "native");
  const roundedError = validatePolygon(quantized, undefined, NATIVE_LIMIT);
  if (roundedError)
    throw new Error(`Polygon is invalid after rounding to millimetres: ${roundedError}`);
  return value;
}

function cross(a: Point, b: Point, c: Point): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function onSegment(a: Point, b: Point, p: Point): boolean {
  return (
    Math.abs(cross(a, b, p)) < EPS &&
    p[0] >= Math.min(a[0], b[0]) - EPS &&
    p[0] <= Math.max(a[0], b[0]) + EPS &&
    p[1] >= Math.min(a[1], b[1]) - EPS &&
    p[1] <= Math.max(a[1], b[1]) + EPS
  );
}

function intersects(a: Point, b: Point, c: Point, d: Point): boolean {
  return (
    (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) ||
    onSegment(a, b, c) ||
    onSegment(a, b, d) ||
    onSegment(c, d, a) ||
    onSegment(c, d, b)
  );
}

export function validatePolygon(points: Point[], bounds?: Bounds, maxVertices = 32): string | null {
  if (!Array.isArray(points) || points.length < 3) return "Add at least three vertices.";
  if (points.length > maxVertices) return `Maximum ${maxVertices} vertices allowed.`;
  for (const p of points) {
    if (!isPoint(p)) return "Each vertex must contain two finite numbers.";
    if (
      bounds &&
      (p[0] < bounds.x_min || p[0] > bounds.x_max || p[1] < bounds.y_min || p[1] > bounds.y_max)
    )
      return "A vertex is outside the map bounds.";
  }

  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return "Add at least three vertices.";
  let area = 0;
  for (const [i, a] of points.entries()) {
    const previous = points[i - 1] ?? last;
    const b = points[i + 1] ?? first;
    if (points.some((p, j) => j !== i && Math.hypot(p[0] - a[0], p[1] - a[1]) < EPS))
      return "Vertices must be distinct.";
    if (Math.abs(cross(previous, a, b)) < EPS)
      return `Move vertex ${i + 1} off the straight edge or remove it.`;
    area += a[0] * b[1] - b[0] * a[1];
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      const c = points[j];
      const d = points[j + 1] ?? first;
      if (c && intersects(a, b, c, d)) return "Polygon edges must not cross or touch.";
    }
  }
  return Math.abs(area) < EPS ? "Polygon must have a nonzero area." : null;
}

// Both SVG rendering and pointer input use the same padded plot.
export const MAP_WIDTH = 400;
export const MAP_PADDING = 24;
export const PLOT_WIDTH = MAP_WIDTH - 2 * MAP_PADDING;
export const SNAP_STEP = 0.25;

export function rectangle([ax, ay]: Point, [bx, by]: Point): Point[] {
  if (ax === bx || ay === by) return [[ax, ay]];
  return [
    [ax, ay],
    [bx, ay],
    [bx, by],
    [ax, by],
  ];
}

export function midpoint(points: Point[], after: number): Point | undefined {
  const a = points[after];
  const b = points[(after + 1) % points.length];
  if (!a || !b) return;
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

// Bound the translation itself so the polygon keeps its shape at the plot edge.
export function moveZone(points: Point[], start: Point, end: Point, b: Bounds): Point[] {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const dx = Math.max(
    b.x_min - Math.min(...xs),
    Math.min(b.x_max - Math.max(...xs), end[0] - start[0]),
  );
  const dy = Math.max(
    b.y_min - Math.min(...ys),
    Math.min(b.y_max - Math.max(...ys), end[1] - start[1]),
  );
  return points.map(([x, y]) => [Number((x + dx).toFixed(6)), Number((y + dy).toFixed(6))]);
}

export function mapProjection(b: Bounds) {
  const scale = PLOT_WIDTH / (b.x_max - b.x_min);
  const height = (b.y_max - b.y_min) * scale;
  return {
    scale,
    height,
    viewHeight: height + 2 * MAP_PADDING,
    sx: (x: number) => MAP_PADDING + (x - b.x_min) * scale,
    sy: (y: number) => MAP_PADDING + (b.y_max - y) * scale,
  };
}

export function radarPoint(
  radar: Radar,
  distance: number,
  angle: number,
  { sx, sy }: ReturnType<typeof mapProjection>,
): Point {
  const radians = (angle * Math.PI) / 180;
  return [sx(radar.x + distance * Math.sin(radians)), sy(radar.y + distance * Math.cos(radians))];
}

export function radarArc(
  radar: Radar,
  distance: number,
  projection: ReturnType<typeof mapProjection>,
) {
  const a = radarPoint(radar, distance, radar.heading - radar.fov / 2, projection);
  const b = radarPoint(radar, distance, radar.heading + radar.fov / 2, projection);
  return `M ${a.join(" ")} A ${distance * projection.scale} ${distance * projection.scale} 0 ${radar.fov > 180 ? 1 : 0} 1 ${b.join(" ")}`;
}

export function targetCoverage(x: number, y: number, radar: Radar) {
  const distance = Math.hypot(x - radar.x, y - radar.y);
  const bearing = (Math.atan2(x - radar.x, y - radar.y) * 180) / Math.PI;
  const offset = ((((bearing - radar.heading + 180) % 360) + 360) % 360) - 180;
  return {
    distance,
    bearing,
    outsideAngle: distance > EPS && Math.abs(offset) > radar.fov / 2 + EPS,
    outsideRange: distance > radar.range + EPS,
  };
}

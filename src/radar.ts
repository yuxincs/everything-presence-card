import type { Entities } from "./discovery.ts";
import { esc } from "./dom.ts";
import {
  MAP_PADDING,
  MAP_WIDTH,
  PLOT_WIDTH,
  mapProjection,
  radarArc,
  targetCoverage,
} from "./geometry.ts";
import { available, unitScale } from "./home-assistant.ts";
import type { Bounds, EntityState, Point, Radar, States } from "./types.ts";
import type { ZoneView } from "./zones.ts";

type Projection = ReturnType<typeof mapProjection>;
export type MapMode = "view" | "edit" | "draw";

function reading(state: EntityState | undefined, scale = 1) {
  if (!state || !available(state) || !state.state.trim()) return undefined;
  const n = Number(state.state);
  return Number.isFinite(n) ? n * scale : undefined;
}

function metres(state: EntityState | undefined) {
  const scale = unitScale(state);
  return scale && reading(state, scale);
}

export function radarMap(
  { targets, slots, angle, range }: Entities,
  states: States,
  zones: ZoneView[] = [],
) {
  const tracking = slots.length > 0 || targets.some((target) => "x" in target);
  const installation = angle ? states[angle] : undefined;
  const degrees = ["°", "º", "deg", "degrees"].includes(
    installation?.attributes.unit_of_measurement ?? "",
  )
    ? reading(installation)
    : undefined;
  const distance = range ? metres(states[range]) : undefined;
  const radar: Radar = {
    x: 0,
    y: 0,
    heading: degrees ?? 0,
    fov: tracking ? 120 : 90,
    range: distance !== undefined && distance >= 0 ? distance : 8,
  };
  const reach = Math.ceil(radar.range) || 8;
  const heading = ((radar.heading % 360) + 360) % 360;
  const edge = Math.min(180, Math.min(heading, 360 - heading) + radar.fov / 2);
  const bounds: Bounds = {
    x_min: -reach,
    x_max: reach,
    y_max: reach,
    y_min: Math.min(0, Math.floor(radar.range * Math.cos((edge * Math.PI) / 180))),
  };
  // Keep saved zones visible if the range shrinks. Draft edits must not move the map.
  for (const { reported } of zones) {
    for (const [x, y] of reported) {
      bounds.x_min = Math.min(bounds.x_min, Math.floor(x));
      bounds.x_max = Math.max(bounds.x_max, Math.ceil(x));
      bounds.y_min = Math.min(bounds.y_min, Math.floor(y));
      bounds.y_max = Math.max(bounds.y_max, Math.ceil(y));
    }
  }
  const description = [
    tracking ? "Nominal LD2450 horizontal field of view: 120°." : "Schematic 90° field of view.",
    degrees === undefined ? "" : `Installation angle: ${degrees}°.`,
    distance === undefined || distance < 0 ? "Default range: 8 m." : `Device range: ${distance} m.`,
  ].join(" ");
  return { radar, bounds, description };
}

function targetMarker(
  target: Entities["targets"][number],
  index: number,
  states: States,
  bounds: Bounds,
  radar: Radar,
  projection: Projection,
) {
  const { name } = target;
  const diagnostic = (detail: string) => ({
    label: `${name}: ${detail}`,
    active: target.active,
    detail,
    marker: "",
  });
  const signal = states[target.active]?.state;
  if (signal === "off") return diagnostic("clear");
  if (!signal) return diagnostic("enable target-active reporting on the sensor");
  if (signal !== "on") return diagnostic(`active signal ${signal}`);
  if ("distance" in target) {
    const distance = metres(states[target.distance]);
    if (distance === undefined || distance < 0) return diagnostic("distance unavailable");
    const result = diagnostic(`${Number(distance.toFixed(3))} m · bearing unknown`);
    if (distance > 0) {
      const heading = (radar.heading * Math.PI) / 180;
      const cx = projection.sx(radar.x + distance * Math.sin(heading));
      const cy = projection.sy(radar.y + distance * Math.cos(heading));
      const x = Math.min(MAP_WIDTH - 40, Math.max(40, cx));
      const y = Math.min(projection.viewHeight - 32, Math.max(32, cy - 6));
      result.marker = `<g data-range-target="${index}"><title>${esc(result.label)}</title>
        <path d="${radarArc(radar, distance, projection)}" class="range-arc" clip-path="url(#map-clip)"/>
        <text x="${x}" y="${y}" class="range-label">${Number(distance.toFixed(2))} m</text>
      </g>`;
    }
    return result;
  }

  const x = metres(states[target.x]);
  const y = metres(states[target.y]);
  if (x === undefined || y === undefined) return diagnostic("coordinates unavailable");

  const notes = [`X ${Number(x.toFixed(3))}, Y ${Number(y.toFixed(3))} m`];
  const outside = x < bounds.x_min || x > bounds.x_max || y < bounds.y_min || y > bounds.y_max;
  const { outsideAngle, outsideRange } = targetCoverage(x, y, radar);
  if (outside) notes.push("outside map");
  if (outsideAngle) notes.push("outside nominal cone angle");
  if (outsideRange) notes.push("beyond drawn range");
  const result = diagnostic(notes.join(" · "));
  if (outside) return result;

  result.marker = `<g data-xy-target="${index}" data-target-name="${esc(name)}"
      transform="translate(${projection.sx(x)} ${projection.sy(y)})" class="target">
    <title>${esc(result.label)}</title>
    <circle class="halo" r="12"/>
    <circle class="dot" r="8"/>
    <text y=".35em">${target.slot}</text>
  </g>`;
  return result;
}

export function vertices(points: Point[], { sx, sy }: Projection) {
  return points.map(([x, y]) => `${sx(x)},${sy(y)}`).join(" ");
}

function zoneShape(
  { zone, points, loadError, draft }: ZoneView,
  index: number,
  projection: Projection,
  selected: boolean,
  invalid: boolean,
) {
  if (!selected && (points.length === 0 || (loadError && !draft))) return "";
  let label = "";
  if (points.length >= 3) {
    // Keep names clear of targets inside a zone and away from the map edges.
    const name =
      (zone.name.length > 20 ? zone.name.slice(0, 19) + "…" : zone.name) + (draft ? " •" : "");
    const margin = MAP_PADDING + name.length * 4;
    const xs = points.map(([x]) => projection.sx(x));
    const center = (Math.min(...xs) + Math.max(...xs)) / 2;
    const x = Math.max(margin, Math.min(MAP_WIDTH - margin, center));
    const top = Math.min(...points.map(([, y]) => projection.sy(y)));
    const y = top < MAP_PADDING + 18 ? Math.max(MAP_PADDING, top) + 16 : top - 6;
    label = `<text class="zone-name" x="${x}" y="${y}">${esc(name)}</text>`;
  }
  return `<g class="zone ${zone.type} ${selected ? "selected" : ""} ${selected && invalid ? "invalid" : ""}" data-zone-index="${index}">
    <title>${esc(zone.name)} · ${zone.type}${draft ? " · draft" : ""}</title>
    <polygon ${selected ? "data-selected-zone" : `data-zone-overlay="${index}"`} points="${vertices(points, projection)}" clip-path="url(#map-clip)"/>
    ${label}
  </g>`;
}

function cone(radar: Radar, description: string, projection: Projection) {
  if (radar.range <= 0) return "";
  const edge = radarArc(radar, radar.range, projection);
  const rings = [0.25, 0.5, 0.75]
    .map(
      (fraction) =>
        `<path class="ring" d="${radarArc(radar, radar.range * fraction, projection)}"/>`,
    )
    .join("");
  return `<path data-coverage d="${edge} L ${projection.sx(radar.x)} ${projection.sy(radar.y)} Z">
    <title>${esc(description)}</title>
  </path>${rings}`;
}

// Keep the units readable on small cards and avoid drawing thousands of grid lines.
function ticks(min: number, max: number, count: number) {
  const step = 2 ** Math.ceil(Math.log2((max - min) / count));
  const start = Math.ceil(min / step);
  return Array.from({ length: count + 1 }, (_, i) => (start + i) * step)
    .filter((value) => value <= max)
    .map((value) => Number(value.toFixed(3)));
}

function axes(b: Bounds, p: Projection) {
  const xLabels = ticks(b.x_min, b.x_max, 6).map(
    (x) => `<text x="${p.sx(x)}" y="${p.viewHeight - 7}">${x}</text>`,
  );
  const yLabels = ticks(b.y_min, b.y_max, 5).map(
    (y) => `<text x="11" y="${p.sy(y)}" dy=".35em">${y}</text>`,
  );
  return `<g class="axis">${xLabels.join("")}${yLabels.join("")}</g>`;
}

function handles(points: Point[], { sx, sy }: Projection) {
  return points
    .map(
      ([x, y], i) => `<g class="handle" data-vertex="${i}" transform="translate(${sx(x)} ${sy(y)})">
    <title>Vertex ${i + 1}: ${x}, ${y} m</title>
    <circle r="12" fill="transparent"/>
    <circle class="vertex" r="4.25"/>
  </g>`,
    )
    .join("");
}

export function radarPlot(
  { radar, bounds, description }: ReturnType<typeof radarMap>,
  entities: Entities,
  states: States,
  zones: ZoneView[],
  selected: number,
  mode: MapMode,
  invalid: boolean,
) {
  const projection = mapProjection(bounds);
  const { sx, sy, height, viewHeight, scale } = projection;
  const origin = `x="${MAP_PADDING}" y="${MAP_PADDING}"`;
  const plot = `${origin} width="${PLOT_WIDTH}" height="${height}"`;
  const targets = entities.targets.map((target, i) =>
    targetMarker(target, i, states, bounds, radar, projection),
  );
  const labels = targets.map((t) => t.label).join("; ");
  const shapes = zones.map((view, i) => zoneShape(view, i, projection, i === selected, invalid));
  const positions = zones[selected]?.points ?? [];
  const cx = sx(radar.x);
  const cy = sy(radar.y);
  const markers = targets.filter((t) => t.marker);
  const svg = `<div class="radar-plot">
    <svg data-map class="${mode === "draw" ? "drawing" : ""}" aria-describedby="target-diagnostics" viewBox="0 0 ${MAP_WIDTH} ${viewHeight}"
      role="img" aria-label="Radar coverage, targets and polygon map">
      <desc id="target-diagnostics">${esc(labels)}</desc>
      <defs>
        <pattern id="grid" width="${scale}" height="${scale}" ${origin} patternUnits="userSpaceOnUse">
          <path d="M ${scale} 0 L 0 0 0 ${scale}" fill="none" stroke="#a6cadf" stroke-opacity=".15" stroke-width="1"/>
          <circle r=".95" fill="#8ca9bc" opacity=".35"/>
        </pattern>
        <pattern id="exclude" width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill="#fa8d7e" fill-opacity=".08"/>
          <path d="M0 6 L6 0 M-1 1 L1 -1 M5 7 L7 5" stroke="#fa8d7e" stroke-opacity=".3" stroke-width=".9"/>
        </pattern>
        <radialGradient id="beam" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${Math.max(radar.range * scale, 1)}">
          <stop stop-color="#47ddcb" stop-opacity=".17"/>
          <stop offset="1" stop-color="#47ddcb" stop-opacity=".035"/>
        </radialGradient>
        <clipPath id="map-clip"><rect ${plot}/></clipPath>
      </defs>
      <rect ${plot} fill="url(#grid)" stroke="#799ab7" stroke-opacity=".18" stroke-width=".6"/>
      ${axes(bounds, projection)}
      <text class="spec" x="${MAP_WIDTH - MAP_PADDING}" y="16"><tspan>${Number(radar.range.toFixed(3))} m</tspan> · ${radar.fov}°</text>
      <g clip-path="url(#map-clip)">${cone(radar, description, projection)}</g>
      ${shapes.join("")}
      <g data-radar transform="translate(${cx} ${cy}) rotate(${radar.heading})">
        <title>Sensor position</title>
        <circle r="6" fill="#123d42" stroke="#6de9cf" stroke-width="1"/>
        <circle r="2.7" fill="#a3fcea"/>
        <path d="M-6.3 -6.3 A9 9 0 0 1 6.3 -6.3 M-9 -9 A12.7 12.7 0 0 1 9 -9" fill="none" stroke="#78edd6" stroke-width="1.3" stroke-linecap="round"/>
      </g>
      ${markers.map((t) => t.marker).join("")}
      ${mode === "view" ? "" : handles(positions, projection)}
    </svg>
  </div>`;
  return { svg, markers };
}

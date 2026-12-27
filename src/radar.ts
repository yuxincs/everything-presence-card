import type { Entities } from "./discovery.ts";
import { esc, updateHTML, updateText } from "./dom.ts";
import {
  MAP_PADDING,
  MAP_WIDTH,
  NATIVE_LIMIT,
  PLOT_WIDTH,
  SNAP_STEP,
  mapProjection,
  midpoint,
  radarArc,
  radarPoint,
  targetCoverage,
} from "./geometry.ts";
import { metres, reading, unitScale } from "./home-assistant.ts";
import type { TargetTrails } from "./trails.ts";
import type { Bounds, EntityState, Point, PointSelection, Radar, States } from "./types.ts";
import type { Draft, ZoneView } from "./zones.ts";

type Projection = ReturnType<typeof mapProjection>;
export type MapMode = "view" | NonNullable<Draft["mode"]>;

function maximumMetres(state: EntityState | undefined) {
  const scale = unitScale(state);
  const max = state?.attributes.max;
  if (scale && max !== undefined && Number.isFinite(max) && max > 0) return max * scale;
  return undefined;
}

export function radarMap(
  { tracking, angle, ranges }: Entities,
  states: States,
  zones: ZoneView[] = [],
) {
  const installation = angle ? states[angle] : undefined;
  const degrees = ["°", "º", "deg", "degrees"].includes(
    installation?.attributes.unit_of_measurement ?? "",
  )
    ? reading(installation)
    : undefined;
  // A number's state is the configured range. Its maximum is only an upper bound.
  const settings = ranges.map((id) => states[id]);
  const distance = settings.map(metres).find((n) => n !== undefined && n >= 0);
  const limit = settings.map(maximumMetres).find((n) => n !== undefined);
  const fallback = limit ?? (tracking ? 6 : 8);
  const radar: Radar = {
    x: 0,
    y: 0,
    heading: degrees ?? 0,
    fov: tracking ? 120 : 90,
    range: distance ?? fallback,
  };
  const reach = Math.ceil(radar.range || fallback);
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
  const [prefix, source] =
    distance !== undefined
      ? ["", "Device range"]
      : limit !== undefined
        ? ["≤", "Range unavailable. Device limit"]
        : ["≈", "Default range"];
  const rangeLabel = `${Number(radar.range.toFixed(3))} m`;
  const description = [
    tracking ? "Nominal LD2450 horizontal field of view: 120°." : "Schematic 90° field of view.",
    degrees === undefined ? "" : `Installation angle: ${degrees}°.`,
    `${source}: ${rangeLabel}.`,
  ].join(" ");
  return { radar, bounds, description, rangeLabel: prefix + rangeLabel };
}

function targetMarker(
  target: Entities["targets"][number],
  index: number,
  bounds: Bounds,
  radar: Radar,
  projection: Projection,
) {
  const { name } = target;
  const diagnostic = (detail: string) => ({
    label: `${name}: ${detail}`,
    entity: target.entity,
    detail,
    marker: "",
    transform: "",
  });
  if (target.state === "off") return diagnostic("clear");
  if (target.state !== "on") return diagnostic(target.state);
  if ("distance" in target) {
    const { distance } = target;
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

  const { x, y } = target;
  if (x === undefined || y === undefined || (x === 0 && y === 0))
    return diagnostic("coordinates unavailable");

  const notes = [`X ${Number(x.toFixed(3))}, Y ${Number(y.toFixed(3))} m`];
  const outside = x < bounds.x_min || x > bounds.x_max || y < bounds.y_min || y > bounds.y_max;
  const { outsideAngle, outsideRange } = targetCoverage(x, y, radar);
  if (outside) notes.push("outside map");
  if (outsideAngle) notes.push("outside nominal cone angle");
  if (outsideRange) notes.push("beyond drawn range");
  const result = diagnostic(notes.join(" · "));
  if (outside) return result;

  result.transform = `translate(${projection.sx(x)} ${projection.sy(y)})`;
  result.marker = `<g data-xy-target="${index}" data-target-name="${esc(name)}" class="target">
    <title></title>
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
    const text = esc(name).replace(
      /^Exclusion Zone /,
      'Excl<tspan class="long">usion Zone</tspan> ',
    );
    label = `<text class="zone-name" x="${x}" y="${y}">${text}</text>`;
  }
  return `<g class="zone ${zone.type} ${selected ? "selected" : ""} ${selected && invalid ? "invalid" : ""}" data-zone-index="${index}">
    <title></title>
    <polygon ${selected ? "data-selected-zone" : `data-zone-overlay="${index}"`} points="${vertices(points, projection)}" clip-path="url(#map-clip)"/>
    ${label}
  </g>`;
}

function cone(radar: Radar, description: string, projection: Projection) {
  if (radar.range <= 0) return "";
  const edge = radarArc(radar, radar.range, projection);
  const center = radarPoint(radar, radar.range, radar.heading, projection);
  const cx = projection.sx(radar.x);
  const cy = projection.sy(radar.y);
  const rings = [0.25, 0.5, 0.75]
    .map(
      (fraction) =>
        `<path class="ring" d="${radarArc(radar, radar.range * fraction, projection)}"/>`,
    )
    .join("");
  return `<radialGradient id="shade" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${radar.range * projection.scale}">
      <stop stop-color="var(--primary-color)" stop-opacity=".16"/>
      <stop offset="1" stop-color="var(--primary-color)" stop-opacity=".05"/>
    </radialGradient>
    <path data-coverage d="${edge} L ${cx} ${cy} Z">
    <title>${esc(description)}</title>
  </path><path class="ring" stroke-dasharray="2 3" d="M${cx} ${cy} L${center.join(" ")}"/>${rings}`;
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

export function handles(
  points: Point[],
  projection: Projection,
  editing: boolean,
  selection?: PointSelection,
) {
  const { sx, sy, scale } = projection;
  const next = selection?.kind === "edge" ? (selection.index + 1) % points.length : undefined;
  const corners = points
    .map(([x, y], i) => {
      const picked = i === selection?.index || i === next;
      return `<g class="handle${picked ? " picked" : ""}" data-vertex="${i}" transform="translate(${sx(x)} ${sy(y)})">
    <title>Vertex ${i + 1}: ${x}, ${y} m</title>
    <circle r="12" fill="transparent"/>
    <circle class="vertex" r="4.25"/>
  </g>`;
    })
    .join("");
  if (selection && next !== undefined) {
    const a = points[selection.index];
    const b = points[next];
    if (a && b)
      return `<polyline class="insert-edge" points="${vertices([a, b], projection)}"/>${corners}`;
  }
  if (!editing || points.length < 3 || points.length >= NATIVE_LIMIT) return corners;
  const inserts = points.map(([x, y], i) => {
    const mid = midpoint(points, i);
    // Short edges can be extended from their starting corner.
    if (!mid || Math.hypot(mid[0] - x, mid[1] - y) * scale < 20) return "";
    return `<g class="handle insert" data-insert="${i}" transform="translate(${sx(mid[0])} ${sy(mid[1])})">
      <title>Insert a corner after vertex ${i + 1}</title>
      <circle r="9" fill="transparent"/>
      <circle class="vertex" r="5.5"/>
      <path d="M-3 0h6M0 -3v6" stroke="currentColor" stroke-width="1.5"/>
    </g>`;
  });
  return inserts.join("") + corners;
}

export function radarPlot(
  container: HTMLElement,
  { radar, bounds, description, rangeLabel }: ReturnType<typeof radarMap>,
  entities: Entities,
  zones: ZoneView[],
  trails: TargetTrails,
  {
    setup,
    mode,
    selected,
    invalid,
    snap,
    selection,
  }: {
    setup: string;
    mode: MapMode;
    selected: number;
    invalid: boolean;
    snap: boolean;
    selection: PointSelection | undefined;
  },
) {
  if (setup) {
    updateHTML(container, `<p class="setup">${esc(setup)}</p>`);
    return { targets: [], count: 0 };
  }
  const projection = mapProjection(bounds);
  const { sx, sy, height, viewHeight, scale } = projection;
  const origin = `x="${MAP_PADDING}" y="${MAP_PADDING}"`;
  const plot = `${origin} width="${PLOT_WIDTH}" height="${height}"`;
  // Unsaved edits belong to the editor, even if the user switches slots.
  const shown =
    selected === -1
      ? zones.map((view) =>
          view.draft ? { ...view, points: view.reported, draft: undefined } : view,
        )
      : zones;
  const shapes = shown.map((view, i) => zoneShape(view, i, projection, i === selected, invalid));
  const positions = zones[selected]?.points ?? [];
  if (mode === "edit" && shapes[selected]) shapes.push(...shapes.splice(selected, 1));
  const drawing = mode === "draw" || mode === "rectangle";
  const gridStep = snap && mode !== "view" ? scale * SNAP_STEP : scale;
  const cx = sx(radar.x);
  const cy = sy(radar.y);
  const svg = `<svg data-map class="${drawing ? "drawing" : mode}" aria-describedby="target-diagnostics" viewBox="0 0 ${MAP_WIDTH} ${viewHeight}"
      role="img" aria-label="Radar coverage, targets and polygon map">
      <desc id="target-diagnostics"></desc>
      <defs>
        <pattern id="grid" width="${gridStep}" height="${gridStep}" ${origin} patternUnits="userSpaceOnUse">
          <path d="M ${gridStep} 0 L 0 0 0 ${gridStep}" fill="none" stroke="currentColor" stroke-opacity=".22"/>
        </pattern>
        <pattern id="exclude" width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 6 L6 0 M-1 1 L1 -1 M5 7 L7 5" stroke="var(--error-color)" stroke-opacity=".45"/>
        </pattern>
        <clipPath id="map-clip"><rect ${plot}/></clipPath>
      </defs>
      <rect ${plot} fill="url(#grid)" stroke="currentColor" stroke-opacity=".12"/>
      ${axes(bounds, projection)}
      <text class="spec" x="${MAP_WIDTH - MAP_PADDING}" y="16"><tspan>${rangeLabel}</tspan> · ${radar.fov}°</text>
      ${cone(radar, description, projection)}
      ${shapes.join("")}
      <g data-radar transform="translate(${cx} ${cy}) rotate(${radar.heading})">
        <title>Sensor position</title>
        <circle r="5" fill="currentColor"/>
        <path d="M-6.3 -6.3 A9 9 0 0 1 6.3 -6.3 M-9 -9 A12.7 12.7 0 0 1 9 -9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      </g>
      <g id="trails" clip-path="url(#map-clip)" aria-hidden="true"></g>
      <g id="markers"></g>
      ${mode === "view" ? "" : `<g data-handles>${handles(positions, projection, mode === "edit", selection)}</g>`}
    </svg>`;
  // Keep the hit areas under the pointer while live readings change.
  updateHTML(container, svg);
  const targets = entities.targets.map((target, i) =>
    targetMarker(target, i, bounds, radar, projection),
  );
  const labels = targets.map((t) => t.label);
  for (const node of container.querySelectorAll<SVGGElement>("[data-zone-index]")) {
    const view = shown[Number(node.dataset.zoneIndex)]!;
    const { zone, draft, points } = view;
    const occupied = entities.occupiedZones.has(zone.entity);
    if (occupied && points.length) labels.push(`${zone.name} occupied`);
    node.toggleAttribute("data-occupied", occupied);
    updateText(
      node.querySelector("title")!,
      `${zone.name} · ${zone.type}${occupied ? " · occupied" : ""}${draft ? " · draft" : ""}`,
    );
  }
  const markers = targets.filter((t) => t.marker);
  updateText(container.querySelector("desc")!, labels.join("; "));
  const layer = container.querySelector("#markers")!;
  updateHTML(layer, markers.map((t) => t.marker).join(""));
  for (const node of layer.querySelectorAll<SVGGElement>("[data-xy-target]")) {
    const { transform, label } = targets[Number(node.dataset.xyTarget)]!;
    if (node.getAttribute("transform") !== transform) node.setAttribute("transform", transform);
    updateText(node.querySelector("title")!, label);
  }
  trails.render(container.querySelector("#trails")!, projection);
  return { targets, count: markers.length };
}

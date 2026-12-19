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
import type {
  Bounds,
  EntityState,
  NormalizedConfig,
  Point,
  Radar,
  RadarConfig,
  States,
} from "./types.ts";
import type { ZoneView } from "./zones.ts";

type Projection = ReturnType<typeof mapProjection>;

function reading(state: EntityState | undefined, scale = 1) {
  if (!state || !available(state) || !state.state.trim()) return undefined;
  const n = Number(state.state);
  return Number.isFinite(n) ? n * scale : undefined;
}

function coverage(config: RadarConfig, entities: Entities, states: States) {
  const { targets, slots, angle, range } = entities;
  const tracking = targets.some((t) => t.x && t.y) || slots.length > 0;
  const fov = config.fov === "auto" ? (tracking ? 120 : 90) : config.fov;
  const notes = [
    config.fov !== "auto"
      ? `Manual field of view: ${fov}°.`
      : tracking
        ? "Nominal LD2450 horizontal field of view: 120°."
        : "Sensor type unknown; using schematic 90° field of view.",
  ];
  const radar: Radar = { ...config, fov };
  if (angle) {
    const state = states[angle];
    const degrees = reading(state);
    if (
      state &&
      degrees !== undefined &&
      ["°", "º", "deg", "degrees"].includes(state.attributes.unit_of_measurement ?? "")
    ) {
      radar.heading += degrees;
      notes.push(
        `Cone follows ${angle} (${state.state}°); reported coordinates are already rotated by the firmware.`,
      );
    } else {
      notes.push(
        `Installation angle unavailable or has unsupported units; using manual heading ${config.heading}°.`,
      );
    }
  }

  const state = range ? states[range] : undefined;
  const scale = unitScale(state);
  const distance = scale && reading(state, scale);
  if (state && distance !== undefined && distance >= 0) {
    radar.range = distance;
    notes.push(`Range follows ${range} (${state.state} ${state.attributes.unit_of_measurement}).`);
  } else {
    notes.push(
      range
        ? `Cannot read a valid Max Distance in m, cm or mm from ${range}; showing manual fallback ${radar.range} m.`
        : `No Max Distance entity found; showing manual range ${radar.range} m.`,
    );
  }
  return { radar, description: notes.join(" ") };
}

function targetMarker(
  target: Entities["targets"][number],
  index: number,
  states: States,
  bounds: Bounds,
  radar: Radar,
  projection: Projection,
) {
  const name = target.name ?? `Target ${index + 1}`;
  const diagnostic = (text: string) => ({ label: `${name}: ${text}`, marker: "" });
  if (target.active) {
    const signal = states[target.active]?.state;
    if (signal === "off") return diagnostic("clear");
    if (!signal)
      return diagnostic(
        "active entity missing; enable target-active reporting or configure its entity",
      );
    if (signal !== "on") return diagnostic(`active signal ${signal}`);
  }
  if (target.coordinateError) return diagnostic(target.coordinateError);
  if (target.distance !== undefined) {
    const distance = reading(states[target.distance], target.scale);
    if (distance === undefined || distance < 0) return diagnostic("distance unavailable");
    const result = diagnostic(`${Number(distance.toFixed(3))} m · bearing unknown`);
    if (distance > 0) {
      result.marker = `<path data-range-target="${index}" d="${radarArc(radar, distance, projection)}"
        fill="none" stroke="#f6bb63" stroke-width="4" stroke-dasharray="8 4"><title>${esc(result.label)}</title></path>`;
    }
    return result;
  }

  const x = reading(states[target.x], target.xScale ?? target.scale);
  const y = reading(states[target.y], target.yScale ?? target.scale);
  if (x === undefined || y === undefined) return diagnostic("coordinates unavailable");

  const notes = [`X ${Number(x.toFixed(3))}, Y ${Number(y.toFixed(3))} m`];
  const outside = x < bounds.x_min || x > bounds.x_max || y < bounds.y_min || y > bounds.y_max;
  const { outsideAngle, outsideRange } = targetCoverage(x, y, radar);
  if (outside) notes.push("outside map");
  if (outsideAngle) notes.push("outside nominal cone angle");
  if (outsideRange) notes.push("beyond drawn range");
  const result = diagnostic(notes.join(" · "));
  if (outside) return result;

  const color = ["#f6bb63", "#79bcff", "#d4a0ff"][((target.slot ?? index + 1) - 1) % 3];
  const cx = projection.sx(x);
  const cy = projection.sy(y);
  result.marker = `<g data-xy-target="${index}" data-target-name="${esc(name)}">
    <circle cx="${cx}" cy="${cy}" r="7" fill="${color}" stroke="#fff" stroke-width="1"><title>${esc(result.label)}</title></circle>
    <text x="${cx + 11}" y="${cy - 8}" fill="${color}" font-size="11">${esc(name)}</text>
  </g>`;
  return result;
}

export function vertices(points: Point[], { sx, sy }: Projection) {
  return points.map(([x, y]) => `${sx(x)},${sy(y)}`).join(" ");
}

function zoneOverlay(view: ZoneView, index: number, projection: Projection) {
  const { zone, points, draft, loadError } = view;
  if (loadError && !draft) return "";
  const exclusion = zone.type === "exclusion";
  const color = exclusion ? "#fa8e94" : "#63d8ba";
  return `<polygon data-zone-overlay="${index}" points="${vertices(points, projection)}" fill="${color}15"
    stroke="${color}" stroke-width="1.5" ${exclusion ? 'stroke-dasharray="6 4"' : ""}>
    <title>${esc(zone.name)} · ${zone.type}${zone.entity ? "" : " · draft"}</title>
  </polygon>`;
}

function cone(radar: Radar, description: string, projection: Projection) {
  if (radar.range <= 0) return "";
  const edge = radarArc(radar, radar.range, projection);
  const rings = [0.25, 0.5, 0.75]
    .map(
      (fraction) =>
        `<path d="${radarArc(radar, radar.range * fraction, projection)}" fill="none" stroke="#63d8ba" stroke-opacity=".18"/>`,
    )
    .join("");
  return `<path data-coverage d="${edge} L ${projection.sx(radar.x)} ${projection.sy(radar.y)} Z" fill="#63d8ba12" stroke="#63d8ba" stroke-opacity=".45">
    <title>${esc(description)}</title>
  </path>${rings}`;
}

export function radarPlot(
  config: NormalizedConfig,
  entities: Entities,
  states: States,
  zones: ZoneView[],
  selected: number,
  invalid: boolean,
) {
  const { radar, description } = coverage(config.radar, entities, states);
  const projection = mapProjection(config.bounds);
  const { sx, sy, height, viewHeight, scale } = projection;
  const origin = `x="${MAP_PADDING}" y="${MAP_PADDING}"`;
  const plot = `${origin} width="${PLOT_WIDTH}" height="${height}"`;
  const targets = entities.targets.map((target, i) =>
    targetMarker(target, i, states, config.bounds, radar, projection),
  );
  const labels = targets.map((t) => t.label).join("; ");
  const overlays = zones
    .map((view, i) => (i === selected ? "" : zoneOverlay(view, i, projection)))
    .join("");
  const current = zones[selected];
  const points = current?.points ?? [];
  const exclusion = current?.zone.type === "exclusion";
  const color = exclusion ? "#fa8e94" : invalid ? "#e7a85a" : "#63d8ba";
  const handles = points
    .map(
      ([x, y], i) => `<circle class="vertex" data-vertex="${i}" cx="${sx(x)}" cy="${sy(y)}" r="5">
      <title>Vertex ${i + 1}: ${x}, ${y} m</title>
    </circle>`,
    )
    .join("");

  return `<div class="radar-plot">
    <svg aria-describedby="target-diagnostics" viewBox="0 0 ${MAP_WIDTH} ${viewHeight}" style="aspect-ratio:${MAP_WIDTH}/${viewHeight}"
      role="img" aria-label="Radar coverage, targets and polygon map. Use coordinate inputs below for keyboard editing.">
      <desc id="target-diagnostics">${esc(labels)}</desc>
      <defs>
        <pattern id="grid" width="${scale}" height="${scale}" ${origin} patternUnits="userSpaceOnUse">
          <path d="M ${scale} 0 L 0 0 0 ${scale}" fill="none" stroke="currentColor" opacity=".10"/>
        </pattern>
        <clipPath id="map-clip"><rect ${plot}/></clipPath>
      </defs>
      <rect ${plot} fill="url(#grid)" stroke="currentColor" stroke-opacity=".15"/>
      <g clip-path="url(#map-clip)">
        ${cone(radar, description, projection)}
        ${overlays}
        <polygon data-selected-zone points="${vertices(points, projection)}" fill="${color}25" stroke="${color}" stroke-width="2" ${exclusion ? 'stroke-dasharray="6 4"' : ""}/>
        ${handles}
        ${targets.map((t) => t.marker).join("")}
        <circle data-radar cx="${sx(radar.x)}" cy="${sy(radar.y)}" r="5" fill="#63d8ba"><title>Sensor position · configured</title></circle>
      </g>
      <text x="${MAP_PADDING}" y="16" fill="currentColor" font-size="11" opacity=".6">Y ↑ · 1 m grid · ${radar.fov}° / ${radar.range} m configured</text>
      <text x="345" y="${viewHeight - 5}" fill="currentColor" font-size="11" opacity=".6">X →</text>
    </svg>
    <div class="legend"><span>Green: detection · Red dashed: exclusion · Coloured dots: targets · Gold arcs: distance</span></div>
  </div>`;
}

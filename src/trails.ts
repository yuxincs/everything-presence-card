import type { Entities } from "./discovery.ts";
import type { mapProjection } from "./geometry.ts";

const FADE_MS = 5_000;
const MAX_POINTS = 50;

interface Trail {
  entity: string;
  points: { x: number; y: number; time: number }[];
}

export class TargetTrails {
  private trails = new Map<number, Trail>();

  clear() {
    this.trails.clear();
  }

  update(targets: Entities["targets"]) {
    const now = performance.now();
    const next = new Map<number, Trail>();
    for (const target of targets) {
      if (!("slot" in target) || target.state !== "on") continue;
      const { slot, x, y, entity } = target;
      if (x === undefined || y === undefined || (x === 0 && y === 0)) continue;

      const previous = this.trails.get(slot);
      const points = previous?.entity === entity ? previous.points : [];
      const last = points.at(-1);
      // Unrelated sensor reports must not refresh a stationary target's trail.
      if (last?.x !== x || last.y !== y) points.push({ x, y, time: now });
      const recent = points.filter((p, i) => i === points.length - 1 || now - p.time < FADE_MS);
      next.set(slot, { entity, points: recent.slice(-MAX_POINTS) });
    }
    this.trails = next;
  }

  render({ sx, sy }: ReturnType<typeof mapProjection>) {
    const now = performance.now();
    let svg = "";
    for (const [slot, { points }] of this.trails) {
      let paths = "";
      for (const [i, end] of points.entries()) {
        const start = points[i - 1];
        if (!start || now - start.time >= FADE_MS) continue;
        // Resume each fade at its original age even when the SVG is replaced.
        paths += `<path d="M${sx(start.x)} ${sy(start.y)}L${sx(end.x)} ${sy(end.y)}"
          style="animation-duration:${FADE_MS}ms;animation-delay:${start.time - now}ms"/>`;
      }
      if (paths)
        svg += `<g data-trail="${slot}" aria-hidden="true" clip-path="url(#map-clip)">${paths}</g>`;
    }
    return svg;
  }
}

import type { Entities } from "./discovery.ts";
import type { mapProjection } from "./geometry.ts";

const FADE_MS = 5_000;
const MAX_POINTS = 50;

interface Trail {
  entity: string;
  points: { x: number; y: number; time: number }[];
  group?: SVGGElement;
}

export class TargetTrails {
  private trails = new Map<number, Trail>();

  clear() {
    for (const trail of this.trails.values()) trail.group?.remove();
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
      const trail: Trail = previous?.entity === entity ? previous : { entity, points: [] };
      const { points, group } = trail;
      const last = points.at(-1);
      // Repeated positions never renew a trail.
      if (last?.x !== x || last.y !== y) points.push({ x, y, time: now });
      while (
        points.length > 1 &&
        (points.length > MAX_POINTS || now - points[0]!.time >= FADE_MS)
      ) {
        points.shift();
        group?.firstElementChild?.remove();
      }
      next.set(slot, trail);
    }
    for (const [slot, trail] of this.trails) {
      if (next.get(slot) !== trail) trail.group?.remove();
    }
    this.trails = next;
  }

  render(layer: Element, { sx, sy }: ReturnType<typeof mapProjection>) {
    const now = performance.now();
    for (const [slot, trail] of this.trails) {
      const { points } = trail;
      if (points.length < 2) {
        trail.group?.remove();
        delete trail.group;
        continue;
      }
      // Each path joins two consecutive points. Only reproject the full history
      // when the map changes. Otherwise, keep existing fades running in place.
      if (trail.group?.parentNode !== layer) {
        trail.group = document.createElementNS("http://www.w3.org/2000/svg", "g");
        trail.group.dataset.trail = String(slot);
        layer.append(trail.group);
      }
      const group = trail.group;
      for (let i = group.childElementCount + 1; i < points.length; i++) {
        const start = points[i - 1]!;
        const end = points[i]!;
        group.insertAdjacentHTML(
          "beforeend",
          `<path d="M${sx(start.x)} ${sy(start.y)}L${sx(end.x)} ${sy(end.y)}"
          style="animation-duration:${FADE_MS}ms;animation-delay:${start.time - now}ms"/>`,
        );
      }
    }
  }
}

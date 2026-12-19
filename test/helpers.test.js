import assert from "node:assert/strict";
import { test } from "node:test";
import "./dom.js";
import {
  decodePolygon,
  encodePolygon,
  mapProjection,
  nativePolygonSlot,
  normalizeConfig,
  settingService,
  targetCoverage,
  validatePolygon,
} from "../everything-presence-card.js";

const triangle = [
  [-1.25, 0],
  [1, 0],
  [0, 2.345],
];
const native = "-1250:0;1000:0;0:2345";

test("polygons round-trip in JSON metres and native millimetres", () => {
  assert.deepEqual(decodePolygon(encodePolygon(triangle)), triangle);
  assert.equal(encodePolygon(triangle, "native"), native);
  assert.deepEqual(decodePolygon(native + ";", "native"), triangle);
  assert.deepEqual(decodePolygon("", "native"), []);
  assert.throws(() => decodePolygon("1.25:0", "native"), /millimetres/);
  assert.throws(() => decodePolygon('[[0,"1"]]'), /vertices/);
});

test("native encoding respects the firmware limit and checks the rounded shape", () => {
  const polygon = Array.from({ length: 21 }, (_, i) => [i, i * i]);
  assert.equal(validatePolygon(polygon), null);
  assert.throws(() => encodePolygon(polygon, "native"), /Maximum 20/);

  const thin = [
    [0, 0],
    [0.0004, 0],
    [0, 1],
  ];
  assert.equal(validatePolygon(thin), null);
  assert.throws(() => encodePolygon(thin, "native"), /after rounding/);
});

test("zones reject crossing edges, duplicate vertices and out-of-bounds points", () => {
  const bowTie = [
    [0, 0],
    [2, 2],
    [0, 2],
    [2, 0],
  ];
  assert.match(validatePolygon(bowTie), /cross/);
  assert.match(validatePolygon([...triangle, triangle[0]]), /distinct/);
  const { bounds } = normalizeConfig({ bounds: { x_min: -1 } });
  assert.match(validatePolygon(triangle, bounds), /outside/);
});

test("native slot discovery respects the different detection and exclusion limits", () => {
  assert.deepEqual(nativePolygonSlot("text.room_polygon_zone_4"), { type: "detection", slot: 4 });
  assert.deepEqual(nativePolygonSlot("text.room_poly_exclusion_2"), { type: "exclusion", slot: 2 });
  assert.equal(nativePolygonSlot("text.room_polygon_zone_5"), null);
  assert.equal(nativePolygonSlot("text.room_polygon_exclusion_3"), null);
  assert.equal(nativePolygonSlot("input_text.room_polygon_zone_1"), null);
});

test("configuration infers native zone types and rejects incompatible mappings", () => {
  const zone = { name: "Fan", entity: "text.room_polygon_exclusion_1" };
  const config = normalizeConfig({ zones: [zone] });
  assert.equal(config.zones[0].type, "exclusion");
  assert.equal(zone.type, undefined);
  assert.throws(
    () => normalizeConfig({ zones: [{ ...zone, type: "detection" }] }),
    /type must match/,
  );
  assert.throws(() => normalizeConfig({ zones: [{ ...zone, format: "json" }] }), /format: native/);
});

test("projection keeps a metre square and maps positive Y upwards", () => {
  const { sx, sy } = mapProjection({ x_min: -4, x_max: 4, y_min: 0, y_max: 6 });
  assert.ok(sx(1) > sx(0));
  assert.equal(sx(1) - sx(0), sy(0) - sy(1));
});

test("radar coverage wraps at north and includes both angle and range boundaries", () => {
  const radar = { x: 1, y: 2, heading: 350, fov: 20, range: 3 };
  assert.deepEqual(targetCoverage(1, 5, radar), {
    distance: 3,
    bearing: 0,
    outsideAngle: false,
    outsideRange: false,
  });
  assert.equal(targetCoverage(2, 2, radar).outsideAngle, true);
  assert.equal(targetCoverage(1, 6, radar).outsideRange, true);
});

test("only explicit initialization can write an unknown native text slot", () => {
  const id = "text.room_polygon_zone_1";
  const slot = { state: "unknown", attributes: {} };
  const options = { initializeText: true };
  assert.throws(() => settingService(id, native, slot), /unavailable/);
  assert.deepEqual(settingService(id, native, slot, options), [
    "text",
    "set_value",
    { entity_id: id, value: native },
  ]);
  assert.throws(() => settingService(id, native, { state: "unavailable" }, options), /unavailable/);
  const smallSlot = { state: "", attributes: { max: native.length - 1 } };
  assert.throws(() => settingService(id, native, smallSlot), /length/);
});

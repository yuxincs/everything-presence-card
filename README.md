# Everything Presence Card

[![CI](https://github.com/yuxincs/everything-presence-card/actions/workflows/ci.yml/badge.svg)](https://github.com/yuxincs/everything-presence-card/actions/workflows/ci.yml)

A Home Assistant dashboard card for Everything Presence sensors. See live presence signals, plot up to three automatically discovered Lite or Pro targets, and draw detection and exclusion zones. An Everything Presence One (EP1) distance reading appears as an arc because it has no bearing.

<img src="https://yuxincs.github.io/everything-presence-card/preview.png" width="480" alt="Living room preview with two tracked targets, green detection zones, a dashed red exclusion zone and editable coordinates" />

## Install

The card uses entities already available in Home Assistant. Enable any disabled target, presence or polygon entities you need on the sensor's device page.

### HACS

1. Open **HACS → ⋮ → [Custom repositories](https://www.hacs.xyz/docs/faq/custom_repositories/)**.
2. Add `https://github.com/yuxincs/everything-presence-card` as a **Dashboard** repository.
3. Find **Everything Presence Card**, download it and refresh the dashboard.

If you manage resources in YAML, use `/hacsfiles/everything-presence-card/everything-presence-card.js` with `type: module`.

### Manual

1. Download `everything-presence-card.js` from [Releases](https://github.com/yuxincs/everything-presence-card/releases) or use the [standalone file](./dist/everything-presence-card.js) from this repository.
2. Copy it to `www/everything-presence-card.js` in your Home Assistant configuration directory. Restart Home Assistant once if you just created `www`.
3. In **Settings → Dashboards → ⋮ → Resources**, [add a JavaScript module](https://contributors.home-assistant.io/frontend/custom-ui/resources/) with URL `/local/everything-presence-card.js`. Refresh the dashboard.

## Add the card

Edit a dashboard, choose **Add card → Everything Presence**, and enter the entity prefix. For example, if a sensor is named `sensor.living_room_target_1_x`, its prefix is `living_room`. You can also paste this into a manual card.

```yaml
type: custom:everything-presence-card
title: Living room
entity_prefix: living_room
```

The card looks for matching target coordinates, active signals, distance, installation angle, detection range and polygon slots. Discovered X/Y targets need both coordinates in `m`, `cm` or `mm` and an active signal that is on. If no X/Y targets are found, the card looks for the EP1 mmWave distance and presence entities.

### Map renamed entities

Use explicit IDs for entities that don't share a prefix. Replace these examples with IDs from **Developer tools → States**. The visual editor accepts JSON for the structured fields.

```yaml
type: custom:everything-presence-card
title: Office
presence_entities:
  - entity: binary_sensor.office_occupied
    name: Occupancy
targets:
  - x: sensor.desk_x
    y: sensor.desk_y
    active: binary_sensor.desk_active
    scale: 0.001
bounds: { x_min: -4, x_max: 4, y_min: 0, y_max: 6 }
radar:
  range_entity: number.office_tracking_range
  angle_entity: number.office_installation_angle
polygon_mode_entity: switch.office_polygon_mode
zones:
  - name: Desk
    entity: text.office_polygon_zone_1
  - name: Fan
    type: exclusion
    entity: text.office_fan
    format: native
```

| Option                | Behavior                                                                                                                                                                                                                                                          |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `targets`             | Use `x` and `y`, or `distance` alone. If set, `active` must be on for the target to appear. Set `scale` to `1` for metres (default), `0.01` for centimetres or `0.001` for millimetres. Use `[]` to disable target discovery.                                     |
| `presence_entities`   | Override automatic signals with a list of binary sensor or input boolean IDs, or objects with `entity` and `name`.                                                                                                                                                |
| `bounds`              | Map limits in metres. Defaults to X from −8 to 8 and Y from 0 to 8.                                                                                                                                                                                               |
| `radar`               | The sensor starts at `x: 0`, `y: 0`. A `heading` of 0° points up and 90° points right. The schematic cone follows the installation angle unless `follow_installation_angle: false`. The default `range` fallback is 8 m. Set `fov` in degrees to override `auto`. |
| `zones`               | Each zone needs a `name`. Set `type` to `detection` or `exclusion`. Supply `points` as `[x, y]` pairs in metres for a draft.                                                                                                                                      |
| `polygon_mode_entity` | Override the automatically discovered switch for native polygons.                                                                                                                                                                                                 |

### Edit a zone

1. Select a zone and choose **Draw polygon**, or drag a vertex or edit its coordinates. Use at least three distinct points and keep edges from crossing.
2. Check **Device polygon entity**. The card can assign a draft to an empty matching slot. If you only want the coordinates, choose **Export points & zone**.
3. On supported firmware, **Enable polygon mode** switches the device from rectangular to polygon zones. Choose **Write polygon** to send the draft. The dot next to the zone name clears when Home Assistant reports the written coordinates.

Native slots include `text.<prefix>_polygon_zone_1` through `_4` and `text.<prefix>_polygon_exclusion_1` through `_2`. The card converts metres to integer millimetres and allows up to 20 native vertices. Use `format: native` for renamed firmware slots. For a custom `input_text` helper, use `format: json` and initialize its value to `[]`. Writing to a helper only updates that helper.

If the device changes while you edit, the card blocks the write. Export your draft before choosing **Reload** to read the new device state.

## Development

Use Node.js 26 and npm. The card, editor, demo, build scripts and tests use strict TypeScript. The browser module has no runtime dependencies.

```sh
npm ci
npx playwright install chromium --only-shell
npm run check
npm run dev
```

Open [the local preview](http://127.0.0.1:8124/) to work with sample entities. Refresh the page to see source changes and reset any simulated writes.

Edit [the card source](src/everything-presence-card.ts) and the modules in `src/`. Run `npm run build` and commit the generated `dist/everything-presence-card.js` with your changes. HACS uses this file when installing from a branch. CI rebuilds it and checks that the committed copy is current.

- `npm run check` runs linting, formatting checks, type checking, the build and the tests.
- `npm run typecheck` runs TypeScript without emitting files. Implicit `any` is an error.
- `npm run lint` rejects explicit `any` and unsafe use of untyped values. Treat external JSON as `unknown` and validate it before use.
- `npm run format` applies Prettier.

### End-to-end tests

`npm test` builds the HACS module and runs [Playwright tests](test/card.spec.ts) in Chromium at desktop and mobile sizes. Run `npm test -- --project=mobile` to focus on the touch layout. On Linux, use `npx playwright install --with-deps chromium --only-shell` to install the browser and system libraries.

Only [Home Assistant](test/home-assistant.ts) is mocked. It serves the built module, replays [recorded readings](test/testdata/README.md) and receives the card’s events and service calls. The browser runs the real card and editor, including SVG drawing, dragging, validation and saving. No Home Assistant credentials or hardware are needed.

CI runs the same tests before publishing. On failure, inspect the screenshot and trace under `test-results/` locally or download the `playwright-failures` artifact from the workflow run. Open a trace with `npx playwright show-trace path/to/trace.zip`.

### README screenshot

Run `npm run build && npm run screenshot` to capture the card in `_site/preview.png`. Playwright loads the built module with the [living-room demo](demo/living-room.ts). The PNG is generated for the README and stays out of Git.

In **Settings → Pages**, select **GitHub Actions** as the source. After the checks pass on `main`, [CI](.github/workflows/ci.yml) publishes the PNG to GitHub Pages. To refresh it manually, run the CI workflow on `main`. Pull requests and release tags cannot update the public image.

### Releases

Push a stable `vX.Y.Z` tag matching `package.json`. For the initial version, run these commands on the reviewed commit after it is on `main`.

```sh
git tag -a v0.0.1 -m "Everything Presence Card 0.0.1"
git push origin v0.0.1
```

For later releases, `npm version patch` updates both npm files, rebuilds the versioned bundle and creates a commit and tag. Push the commit and tag with `git push origin main --follow-tags`. The [release workflow](.github/workflows/release.yml) runs the [shared checks](.github/workflows/checks.yml) and publishes the tested JavaScript file with generated GitHub release notes.

## License

[Apache License 2.0](LICENSE)

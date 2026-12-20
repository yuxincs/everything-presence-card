# <img src="src/icon.svg" width="36" height="36" alt="" align="absmiddle" /> Everything Presence Card

[![CI](https://github.com/yuxincs/everything-presence-card/actions/workflows/ci.yml/badge.svg)](https://github.com/yuxincs/everything-presence-card/actions/workflows/ci.yml)

<p align="center">
  <img src="https://yuxincs.github.io/everything-presence-card/preview.png" width="640" alt="Living room radar with two occupied zones, two clear zones, striped exclusions, an entry zone and live signals on the right" />
</p>

This Home Assistant dashboard card shows what your Everything Presence sensor detects in real time. See whether a room is occupied and follow movement on the radar. Draw detection zones to monitor specific areas, exclusion zones to ignore unwanted movement and entry zones around doorways.

## Install

Install a [published release](https://github.com/yuxincs/everything-presence-card/releases). The preview above follows `main` and may show changes coming in the next release.

The card uses entities already available in Home Assistant. Enable any disabled target, presence or polygon entities you need on the sensor's device page.

### HACS

1. Open **HACS → ⋮ → [Custom repositories](https://www.hacs.xyz/docs/faq/custom_repositories/)**.
2. Add `https://github.com/yuxincs/everything-presence-card` as a **Dashboard** repository.
3. Find **Everything Presence Card**, download the latest release and refresh the dashboard.

If you manage resources in YAML, use `/hacsfiles/everything-presence-card/everything-presence-card.js` with `type: module`.

### Manual

1. Download [`everything-presence-card.js`](https://github.com/yuxincs/everything-presence-card/releases/latest/download/everything-presence-card.js) from the latest release.
2. Copy it to `www/everything-presence-card.js` in your Home Assistant configuration directory. Restart Home Assistant once if you just created `www`.
3. In **Settings → Dashboards → ⋮ → Resources**, [add a JavaScript module](https://contributors.home-assistant.io/frontend/custom-ui/resources/) with URL `/local/everything-presence-card.js`. Refresh the dashboard.

## Add the card

In dashboard edit mode, choose **Add card → Everything Presence** or **Edit** on an existing card. Select your Everything Presence One, Lite or Pro from **Device** and choose **Save**. Leave **Title** blank to follow the device’s name in Home Assistant.

The dropdown uses Home Assistant’s device registry. It saves the device ID so the card follows the same sensor when you rename it. For YAML, replace the example ID with your device ID from Home Assistant.

```yaml
type: custom:everything-presence-card
title: Living room
device_id: "0123456789abcdef0123456789abcdef"
```

The card discovers presence signals, targets, radar range, installation angle and polygon zones on the selected device. Enable both **X** and **Y** for each target in Home Assistant. The card accepts millimetres, centimetres, metres, inches and feet.

Existing cards using `entity_prefix` keep working. When registry data is unavailable, the dropdown can still group recognizable entity IDs by prefix. Editing the card does not write to the sensor.

The Lite and Pro show up to three numbered targets on the radar. Each moving target leaves a trail that fades over five seconds. Trails stay in the card's memory and clear when the target disappears. Turn on reduced motion in your system settings to hide them. The One reports distance without direction, so the radar shows an arc.

The radar shows detection zones in green and entry zones in purple on a one-metre grid. A stronger fill marks zones where the device reports presence. Stripes show the full exclusion area, even beyond the shaded radar sector.

The panel to the right shows occupancy, zone detection and target coordinates. Expand **Occupancy** to see mmWave, PIR and other available sensor readings. If the device holds occupancy after losing a target, **Assumed** shows the remaining time reported by the sensor. Tap a status to open its Home Assistant entity. On narrow cards, filled dots mean detected and hollow dots mean clear.

If a zone is missing, enable its binary sensor on the device page in Home Assistant. For example, look for **Zone 2 Occupancy** on the Lite or **Zone 2 Presence** on the Pro. Each zone follows its own timeout, so it can stay detected after a target moves away.

Expand a target's name to see its distance, angle and speed when available. Tap a reading to open its entity in Home Assistant.

If the Pro detects presence but shows no dots, check **Target Tracking Detail**. Choose **Targets Position** for coordinates or **Above + Speed and Resolution** for all readings. When tracking is disabled, tap **Target tracking** in the signal list to open the setting. The card uses **Target Active** when reported and falls back to X/Y in position-only modes or when the flag is unavailable. Empty slots report (0, 0).

The shaded area follows the device’s range setting. The [Pro](https://docs.everythingsmart.io/docs/products/everything-presence-pro/using-everything-presence-pro/home-assistant-entities) uses **Tracking Detection Range**. The [Lite and One](https://docs.everythingsmart.io/docs/products/knowledge-base-articles/technical-entity-reference) use **Max Distance** and **mmWave Max Distance**, respectively. Changing the setting in Home Assistant rescales the map. Saved zones stay visible even when they extend beyond the new range.

The card draws a fixed 120° field of view for tracking radars and a schematic 90° for other devices. The installation angle reported by the device rotates the sector.

If the setting is unavailable, the card checks for a matching read-only range sensor. **≤** marks the entity’s upper limit when there’s no live value. **≈** marks a default of 6 m for tracking radars or 8 m otherwise.

### Draw or edit a zone

1. Choose a slot below the radar or tap an existing zone on the map. Depending on your device, the dropdown lists **Zone 1–4**, **Exclusion Zone 1–2** and **Entry 1–2**. Place entry zones across doorways so the sensor can recognize likely exits.
2. Choose **Draw zone** for an empty slot or **Edit zone** for an existing one. On narrow cards, the map expands to use the space normally occupied by signals.
   - For a polygon, tap at least three points, then choose **Finish drawing**. Keep the edges from crossing.
   - For a rectangle, choose **Rectangle**, then drag or tap two opposite corners. The card saves it as a four-point polygon.
   - Drag the inside of a zone to move it. Drag a corner to reshape it or drag **+** on an edge to add a corner. Use **Redraw** to replace the shape.
   - Turn on **Snap ¼ m** to draw and move in quarter-metre steps. **Coordinates** still accepts precise values.
3. Check the destination entity below the controls. If needed, **Enable polygon mode** switches the sensor from rectangular to polygon zones.
4. Choose **Apply**. The dot beside the zone name clears and **Applied** appears when Home Assistant reports the saved coordinates.

To clear a saved zone, choose **Edit zone → Delete zone**. Check the selected slot and choose **Apply deletion** or **Cancel**. An unfinished drawing cannot clear a saved zone.

Open **Coordinates** to enter exact values in metres. Use **+** to insert a vertex after a row and move it off the straight edge, or **×** to remove a vertex. The device accepts up to 20 vertices per zone. If the device changes while you edit, the card blocks the write. Choose **Export points** to copy your draft before using **Reload** to read the new device state.

## Development

Use Node.js 26 and npm. The card, editor, demo, build scripts and tests use strict TypeScript. The browser module has no runtime dependencies.

```sh
npm ci
npx playwright install chromium --only-shell
npm run check
npm run dev
```

Open [the local preview](http://127.0.0.1:8124/) to work with sample entities. Choose **Edit** above the card to open the simulated dashboard dialog. Refresh the page to see source changes and reset any simulated writes.

Edit [the card source](src/everything-presence-card.ts) and the modules in `src/`. Run `npm run build` to generate `dist/everything-presence-card.js` locally. Git ignores `dist/`.

- `npm run check` runs linting, formatting checks, type checking, the build and the tests.
- `npm run typecheck` runs TypeScript without emitting files. Implicit `any` is an error.
- `npm run lint` rejects explicit `any` and unsafe use of untyped values. Treat external JSON as `unknown` and validate it before use.
- `npm run format` applies Prettier.

### End-to-end tests

`npm test` builds the HACS module and runs [Playwright tests](test/card.spec.ts) in Chromium at desktop and mobile sizes. Run `npm test -- --project=mobile` to focus on the touch layout. On Linux, use `npx playwright install --with-deps chromium --only-shell` to install the browser and system libraries.

Only [Home Assistant](test/home-assistant.ts) is mocked. It serves the built module, replays [device readings and simulated updates](test/testdata/README.md) and receives the card’s events and service calls. The browser runs the real card and editor, including SVG drawing, dragging, validation and saving. No Home Assistant credentials or hardware are needed.

CI runs the same tests before publishing. On failure, inspect the screenshot and trace under `test-results/` locally or download the `playwright-failures` artifact from the workflow run. Open a trace with `npx playwright show-trace path/to/trace.zip`.

### README screenshot

Run `npm run build && npm run screenshot` to capture the card in `_site/preview.png`. Playwright loads the built module with the [living-room demo](demo/living-room.ts). The PNG is generated for the README and stays out of Git.

In **Settings → Pages**, select **GitHub Actions** as the source. After the checks pass on `main`, [CI](.github/workflows/ci.yml) publishes the PNG to GitHub Pages. To refresh it manually, run the CI workflow on `main`. Pull requests and release tags cannot update the public image.

### Releases

From a clean `main` branch, bump the version and push the resulting commit and tag.

```sh
npm version patch
git push origin main --follow-tags
```

The [release workflow](.github/workflows/release.yml) verifies that the stable `vX.Y.Z` tag matches `package.json`, runs the [shared checks](.github/workflows/checks.yml) and attaches the tested `everything-presence-card.js` to the GitHub release. HACS and manual installations use this same file.

## License

[Apache License 2.0](LICENSE)

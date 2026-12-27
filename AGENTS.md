# Developing Everything Presence Card

Use Node.js 26 and npm. The card, editor, demo, build scripts and tests use strict TypeScript. The browser module has no runtime dependencies.

```sh
npm ci
npx playwright install chromium --only-shell
npm run check
npm run dev
```

Open [the local preview](http://127.0.0.1:8124/) to work with sample entities. Choose **Edit** above the card to open the simulated dashboard dialog. Refresh the page to see source changes and reset any simulated writes.

## Build and checks

Edit [the card entry point](src/everything-presence-card.ts) and the modules in `src/`. `npm run build` checks types, then bundles and minifies the card with esbuild into `dist/everything-presence-card.js`. Use `npm run dev` for an unminified preview. Keep generated files out of Git.

- `npm run check` runs linting, formatting checks, type checking, the build and the tests.
- `npm run typecheck` runs TypeScript without emitting files. Implicit `any` is an error.
- `npm run lint` rejects explicit `any` and unsafe use of untyped values. Treat external JSON as `unknown` and validate it before use.
- `npm run format` applies Prettier.

## Card behavior

- Resolve entities by `device_id` and preserve the `entity_prefix` fallback for existing cards. Editing the dashboard configuration never writes to the sensor.
- Convert distances to metres before plotting. A target at (0, 0) is empty. Some tracking modes report positions without an active flag.
- Use the live range setting or its read-only sensor. The [Pro](https://docs.everythingsmart.io/docs/products/everything-presence-pro/using-everything-presence-pro/home-assistant-entities) uses **Tracking Detection Range**. The [Lite and One](https://docs.everythingsmart.io/docs/products/knowledge-base-articles/technical-entity-reference) use **Max Distance** and **mmWave Max Distance** respectively. Mark upper bounds with **≤** and fallback values with **≈**.
- Tracking radars use a 120° sector and a 6 m fallback. Other devices use a schematic 90° sector and an 8 m fallback. Rotate the sector by the reported installation angle and keep saved zones visible outside it.
- Native polygons use up to 20 vertices in millimetres (`x:y;x:y;…`). Validate drafts before writing, require explicit confirmation for deletion and wait for Home Assistant to report the saved value.

## End-to-end tests

`npm test` builds the HACS module and runs the [Playwright specs](test/) in Chromium at desktop and mobile sizes. Run `npm test -- --project=mobile` to focus on the touch layout. On Linux, use `npx playwright install --with-deps chromium --only-shell` to install the browser and system libraries.

Test user-visible behavior in the browser. Keep the mock limited to [Home Assistant](test/home-assistant.ts). It serves the built module, replays [device readings and simulated updates](test/testdata/README.md) and receives the card’s events and service calls. The browser runs the real card and editor, including SVG drawing, dragging, validation and saving. No Home Assistant credentials or hardware are needed.

CI runs the same tests before publishing. On failure, inspect the screenshot and trace under `test-results/` locally or download the `playwright-failures` artifact from the workflow run. Open a trace with `npx playwright show-trace path/to/trace.zip`.

## README screenshot

Run `npm run build && npm run screenshot` to capture the card in `_site/preview.png`. The interactive preview and Playwright screenshot share the [living-room demo](demo/living-room.ts). Change the sample entities there. The PNG is generated for the README and stays out of Git.

In **Settings → Pages**, select **GitHub Actions** as the source. After the checks pass on `main`, [CI](.github/workflows/ci.yml) publishes the PNG to GitHub Pages. To refresh it manually, run the CI workflow on `main`. Pull requests and release tags cannot update the public image.

## Releases

Pin external GitHub Actions to exact published version tags. Use a clean `main` branch for releases. For a patch release, bump the version and push the resulting commit and tag.

```sh
npm version patch
git push origin main --follow-tags
```

The [release workflow](.github/workflows/release.yml) verifies that the stable `vX.Y.Z` tag matches `package.json`, runs the [shared checks](.github/workflows/checks.yml) and attaches the tested `everything-presence-card.js` to the GitHub release. HACS and manual installations use this same file.

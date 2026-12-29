# <img src="src/icon.svg" width="36" height="36" alt="" align="absmiddle" /> Everything Presence Card

[![CI](https://github.com/yuxincs/everything-presence-card/actions/workflows/ci.yml/badge.svg)](https://github.com/yuxincs/everything-presence-card/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/yuxincs/everything-presence-card)](https://github.com/yuxincs/everything-presence-card/releases/latest)
[![HACS Default](https://img.shields.io/badge/HACS-Default-41BDF5)](https://my.home-assistant.io/redirect/hacs_repository/?owner=yuxincs&repository=everything-presence-card&category=plugin)
[![Downloads](https://img.shields.io/github/downloads/yuxincs/everything-presence-card/everything-presence-card.js?displayAssetName=false)](https://github.com/yuxincs/everything-presence-card/releases)
[![License](https://img.shields.io/github/license/yuxincs/everything-presence-card)](LICENSE)

<p align="center">
  <img src="https://yuxincs.github.io/everything-presence-card/preview.png" width="640" alt="Living room radar with two target trails, four detection zones, two striped exclusion zones and a doorway" />
</p>

This card shows movement and occupancy on a live radar in Home Assistant. Draw detection zones around seating areas, exclusion zones to ignore movement from fans, and entry zones across doorways.

Everything Presence **Lite** and **Pro** track up to three targets. The **One** shows distance as an arc.

<!-- ha-marketplace:exclude-start -->

## Install

### Add from the Home Assistant Marketplace (recommended)

[![Add Everything Presence Card to Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=yuxincs&repository=everything-presence-card&category=plugin "Add Everything Presence Card to Home Assistant")

Use the button or search for **Everything Presence Card** under **Settings → Marketplace**. Select **Install**, confirm the version, and reload your browser.

On Home Assistant versions before 2026.11, find [**Everything Presence Card**](https://my.home-assistant.io/redirect/hacs_repository/?owner=yuxincs&repository=everything-presence-card&category=plugin) in the default HACS catalog. Select **Download** and reload your browser.

The preview may show features newer than the [latest release](https://github.com/yuxincs/everything-presence-card/releases/latest).

<details>
<summary>Manual installation</summary>

1. Download [`everything-presence-card.js`](https://github.com/yuxincs/everything-presence-card/releases/latest/download/everything-presence-card.js) from the latest release.
2. Copy it into `www/` in your Home Assistant configuration directory. Restart Home Assistant if you just created `www/`.
3. Under **Settings → Dashboards → ⋮ → Resources**, [add a JavaScript module](https://contributors.home-assistant.io/frontend/custom-ui/resources/) at `/local/everything-presence-card.js`. Refresh your dashboard.

</details>

<!-- ha-marketplace:exclude-end -->

## Add the card

Edit your dashboard and choose **Add card → Everything Presence**. Select your **Device** and save. Leave **Title** blank to use the device name.

<details>
<summary>YAML configuration</summary>

Replace the example ID with your Home Assistant device ID.

```yaml
type: custom:everything-presence-card
device_id: "0123456789abcdef0123456789abcdef"
title: Living room
```

If you manage dashboard resources in YAML, add the URL shown in the Marketplace install dialog with `type: module`. For older HACS installations, use `/hacsfiles/everything-presence-card/everything-presence-card.js`.

</details>

The radar shows all saved zones on a grid, with stripes for exclusion zones. Tap a numbered target for its measurements or open **Signals** for all readings. Expand **Occupancy** for individual sensors. Tap a reading to open its Home Assistant entity.

Home Assistant remembers which signal panels you leave open for each sensor. Sign in with the same account to restore them on another device.

## Draw or edit zones

1. Tap **Edit zones** and select a slot, or tap a zone on the radar. Choose **Draw zone** or **Edit zone**.
2. Tap at least three corners and choose **Finish drawing**, or choose **Rectangle** and tap two opposite corners. Drag a corner to reshape the zone or drag inside to move it.
3. Drag **+** on an edge to insert a corner, or tap **+** and then tap the new location. Tap an existing corner for **Add point** or **Remove point**. A zone needs 3–20 points.
4. If prompted, choose **Enable polygon mode**. Choose **Apply** to save to the sensor, then **Done** to return to the radar.

For precise edits, open **Coordinates** and enter values in metres. To remove a saved zone, choose **Edit zone → Delete zone → Apply deletion**.

## Missing zones or targets?

- **Zones** — Enable the zone’s polygon and presence or occupancy entities on the device page.
- **Targets** — Enable both **X** and **Y** for each target. On the Pro, set **Target Tracking Detail** to **Targets Position** or higher.

---

[Development guide](AGENTS.md) · [Apache License 2.0](LICENSE)

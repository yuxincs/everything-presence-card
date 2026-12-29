# <img src="src/icon.svg" width="36" height="36" alt="" align="absmiddle" /> Everything Presence Card

<!-- ha-marketplace:exclude-start -->

[![CI](https://github.com/yuxincs/everything-presence-card/actions/workflows/ci.yml/badge.svg)](https://github.com/yuxincs/everything-presence-card/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/yuxincs/everything-presence-card)](https://github.com/yuxincs/everything-presence-card/releases/latest)
[![HACS Default](https://img.shields.io/badge/HACS-Default-41BDF5)](https://my.home-assistant.io/redirect/hacs_repository/?owner=yuxincs&repository=everything-presence-card&category=plugin)
[![Downloads](https://img.shields.io/github/downloads/yuxincs/everything-presence-card/everything-presence-card.js?displayAssetName=false)](https://github.com/yuxincs/everything-presence-card/releases)
[![License](https://img.shields.io/github/license/yuxincs/everything-presence-card)](LICENSE)

<!-- ha-marketplace:exclude-end -->

<p align="center">
  <img src="https://yuxincs.github.io/everything-presence-card/preview.png" width="640" title="The preview may include features from the next release." alt="Living room radar with two target trails, four detection zones, two striped exclusion zones and a doorway" />
</p>

This Home Assistant card shows movement and occupancy on a live radar. Draw a detection zone around a desk, an exclusion zone to ignore a spinning fan, or an entry zone across a doorway.

**Everything Presence Lite** and **Pro** show up to three numbered targets and their trails. **Everything Presence One** shows the target’s distance as an arc when available.

<!-- ha-marketplace:exclude-start -->

## Install

Install from the **Home Assistant Marketplace** to get new versions under **Settings → Updates**.

[![Open Everything Presence Card in the Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=yuxincs&repository=everything-presence-card&category=plugin "Add Everything Presence Card to Home Assistant")

1. Open **Everything Presence Card** with the button above or search for it under **Settings → Marketplace**.
2. Select **Install**, confirm the version, and reload your browser.

On Home Assistant 2026.10 or earlier, [open the card in HACS](https://my.home-assistant.io/redirect/hacs_repository/?owner=yuxincs&repository=everything-presence-card&category=plugin), select **Download**, and reload your browser.

<details>
<summary>Manual installation</summary>

1. Download [`everything-presence-card.js`](https://github.com/yuxincs/everything-presence-card/releases/latest/download/everything-presence-card.js) from the latest release.
2. Copy it into `www/` in your Home Assistant configuration directory. Restart Home Assistant if you just created `www/`.
3. Under **Settings → Dashboards → ⋮ → Resources**, [add a JavaScript module](https://contributors.home-assistant.io/frontend/custom-ui/resources/) at `/local/everything-presence-card.js`. Refresh your dashboard.

</details>

<!-- ha-marketplace:exclude-end -->

## Add the card

1. Check that your sensor appears under **Settings → Devices & services → Devices**.
2. Edit your dashboard and choose **Add card → Everything Presence**.
3. Choose your sensor under **Device**. Leave **Title** blank to use the device name, then select **Save**.

<details>
<summary>YAML configuration</summary>

Open the sensor’s device page in your browser. Replace the example `device_id` with the ID at the end of the URL.

```yaml
type: custom:everything-presence-card
device_id: "0123456789abcdef0123456789abcdef"
title: Living room
```

If you manage dashboard resources in YAML, add the URL shown in the Marketplace install dialog with `type: module`. For older HACS installations, use `/hacsfiles/everything-presence-card/everything-presence-card.js`.

</details>

## Read the radar

Striped areas are exclusion zones. Tap a numbered target to see its measurements.

Open **Signals** for all readings, then expand **Occupancy** to see which sensors are active. Tap a reading to open its Home Assistant entity.

Home Assistant remembers which panels you leave open for each sensor across devices signed in to the same account.

## Draw or edit zones

Tap **Edit zones** and choose a zone, or tap a saved zone on the radar.

- **New zone.** Select **Draw zone**, tap 3–20 corners, then select **Finish drawing**. For a rectangle, choose **Rectangle** and tap two opposite corners.
- **Saved zone.** Select **Edit zone**. Drag a corner to reshape the zone or drag inside it to move the whole zone.

If prompted, select **Enable polygon mode** to switch the sensor from rectangular to polygon zones.

Select **Apply** to save the zone to your sensor. Wait for **Applied**, then select **Done**.

<details>
<summary>Edit points, set coordinates, or delete a zone</summary>

- **Add a point.** Drag **+** on an edge, or tap **+** and then tap the new location. For a short edge, tap a corner and select **Add point**.
- **Remove a point.** Tap a corner and select **Remove point**. Keep at least three corners.
- **Set precise positions.** Select **Snap ¼ m** to align points to the grid, or open **Coordinates** to enter values in metres.
- **Delete a zone.** Select **Edit zone → Delete zone → Apply deletion**.

</details>

## Missing zones or targets?

On the sensor’s device page, open the list of disabled entities. To enable one, select it, open its settings, turn on **Enabled**, and select **Update**.

- **Can’t see Edit zones?** Enable a polygon entity, such as **Polygon Zone 1**.
- **Zone visible but no occupancy?** Enable its presence or occupancy entity, such as **Zone 1 Presence**.
- **No targets on Lite or Pro?** Enable both **X** and **Y** for each target. Set **Tracking Behaviour** (Lite) or **Target Tracking Detail** (Pro) to **Targets Position** or higher.

---

[Development guide](AGENTS.md) · [Apache License 2.0](LICENSE)

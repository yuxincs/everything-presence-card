# Device readings

The Lite and One fixtures contain snapshots or updates for `hass.states`, keyed by anonymized entity ID. The Pro fixture contains ESPHome entity definitions. The mock merges updates while preserving entities that did not change.

## Everything Presence Pro

[`pro.json`](pro.json) is a redacted subset of an ESPHome diagnostic export for Everything Presence Pro firmware 1.3.4. It preserves the entity definitions under `data.storage_data`. Device identifiers, network settings and unrelated diagnostics are omitted.

[`proStates`](../pro.ts) maps these definitions to Home Assistant state attributes. The [browser tests](../card.spec.ts) supply simulated readings because the export contains no live values. For example, the tracking range has a 600 cm upper limit. The tests change the setting to 425 cm while keeping the static presence range at 20 m.

All three target slots follow the [Pro firmware’s reporting modes](https://github.com/EverythingSmartHome/everything-presence-pro/blob/v1.3.4/common/ld2450-base.yaml). The tests also replay the same position in millimetres and inches to cover [Home Assistant’s unit conversion](https://github.com/home-assistant/core/blob/2026.12.2/homeassistant/util/unit_system.py).

## Everything Presence Lite

[`lite.json`](lite.json) replays Target 1 from the [ESPHome log in Lite issue #282](https://github.com/EverythingSmartHome/everything-presence-lite/issues/282). The target clears at 14:36:59, reappears at 14:37:01 and moves again that second. The log reports X and Y in whole millimetres. The fixture maps the readings to Home Assistant sensor IDs and converts ON and OFF to `on` and `off`. The final update only changes X and Y.

## Everything Presence One

[`one.json`](one.json) contains two independent samples from different devices.

- `signals` uses the [Home Assistant state table in One issue #235](https://github.com/EverythingSmartHome/everything-presence-one/issues/235). The mmWave sensor is on while occupancy and PIR are off. The 12 m value is the configured maximum distance.
- `distance` uses the [Home Assistant screenshot attached to One issue #119](https://github.com/EverythingSmartHome/everything-presence-one/issues/119#issuecomment-1808018956). The fixture maps the first target’s displayed distance of 2.73 m to the single-distance entity `sensor.everything_presence_one_mmwave_target_distance`. Only the mmWave, occupancy and distance readings are included.

## Adding a capture

Copy just the relevant states and units from **Developer Tools → States** in Home Assistant. Replace device and room identifiers with a generic prefix, preserve the entity suffixes and record the source and any conversions here. Omit names, timestamps, network addresses, credentials and unrelated entities. Keep test-specific inputs such as writable polygon slots, example zones and simulated service errors in [the browser tests](../card.spec.ts).

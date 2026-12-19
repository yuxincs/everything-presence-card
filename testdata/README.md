# Device readings

Each JSON object is a snapshot or update for `hass.states`, keyed by anonymized entity ID. States are strings. The mock merges updates while preserving entities that did not change.

## Everything Presence Lite

[`lite.json`](lite.json) replays Target 1 from the [ESPHome log in Lite issue #282](https://github.com/EverythingSmartHome/everything-presence-lite/issues/282). The target clears at 14:36:59, reappears at 14:37:01 and moves again that second. The log reports X and Y in whole millimetres. The fixture maps the readings to Home Assistant sensor IDs and converts ON and OFF to `on` and `off`. The final update only changes X and Y.

## Everything Presence One

[`one.json`](one.json) contains two independent samples from different devices.

- `signals` uses the [Home Assistant state table in One issue #235](https://github.com/EverythingSmartHome/everything-presence-one/issues/235). The mmWave sensor is on while occupancy and PIR are off. The 12 m value is the configured maximum distance.
- `distance` uses the [Home Assistant screenshot attached to One issue #119](https://github.com/EverythingSmartHome/everything-presence-one/issues/119#issuecomment-1808018956). The fixture maps the first target’s displayed distance of 2.73 m to the single-distance entity `sensor.everything_presence_one_mmwave_target_distance`. Only the mmWave, occupancy and distance readings are included.

## Adding a capture

Copy just the relevant states and units from **Developer Tools → States** in Home Assistant. Replace device and room identifiers with a generic prefix, preserve the entity suffixes and record the source and any conversions here. Omit names, timestamps, network addresses, credentials and unrelated entities. Keep test-specific inputs such as writable polygon slots, example zones and simulated service errors in [the browser tests](../test/card.spec.ts).

# Zigbee command-path watchdog and recovery

Status as of 12 Dec 2026. Home Assistant holds the live automations; the YAML files in this folder are exports kept as a record.

## Why this exists

From Wednesday 9 Dec (about 22:00) to Friday 11 Dec (16:25), Home Assistant's commands stopped reaching the Zigbee heating devices, while the devices' state reports kept arriving in HA. Nothing alerted on it. It was found when the heating ran outside its schedule and the hot water stayed on.

### What is established (from Z2M logs and HA history)

- The schedules were correct. Thermostat Pro Timeline and the hot-water automation sent the right commands at the right times. The fault was delivery.
- **Wed 22:00–22:30, partial failure.** Of the 22:00 commands to the hall (SLR2), Study, Bedroom S and Bedroom W, only Bedroom W took its value. At 22:30 the lounge window TRV took its value and the wall TRV did not. The 22:00 hot-water OFF was not applied. The Z2M log showed no errors or warnings.
- **Wed 22:32–22:36.** HA Core 2026.12.1 was installed and HA restarted. From then on no HA command reached any device.
- **Fri 16:25.** Restarting the Zigbee2MQTT app fixed it immediately.
- Throughout, the SLT3 thermostat's own controls kept working. It talks to the receiver directly, not through HA or Z2M. Every change during the outage that did take effect was made by hand at the SLT3.
- Consequences: hot water on for about 25½ hours (Wed 21:00 to Thu 23:33, ended by hand at the SLT3); daytime setbacks missed in every room.
- Z2M's memory grew from 115 MB to 483 MB over the two days.
- Z2M was driving the SONOFF Dongle Plus V2 (Dongle-E) with the deprecated `ezsp` driver, on EmberZNet 7.4.4 firmware.

### What is not established

- Where in the chain (MQTT broker, Z2M, dongle driver, dongle, radio) the commands were lost. Z2M only logs incoming commands at debug level, so the logs cannot show it.
- Why it started about 22:00 Wed, before the HA update.
- Whether the HA update restart made it worse or only coincided with it getting worse.
- What the memory growth means.
- Why the boiler did not fire from about 23:47 Wed to 06:04 Thu while the receiver reported a heating call at 20.5 °C and the hall fell to 18.3 °C. Nobody used the SLT3 then; the boiler has no clock and there is no old programmer in the wiring. Parked as unexplained.

## Changes made on 12 Dec 2026

| Change | Detail |
|---|---|
| Backup before changes | HA partial backup `71fef88b`: HA config, Zigbee2MQTT and Mosquitto apps, no history database. Stored on the HA machine only. |
| Z2M driver `ezsp` → `ember` | App option `serial.adapter: ember`. No firmware flashing needed: the dongle already runs EmberZNet 7.4.4.0 (EZSP v13), which the ember driver supports. On restart: "Adapter network matches config", 13 devices joined, no re-pairing. Running config confirmed `adapter: ember`, `rtscts: false`, 115200 baud. |
| Versions checked | Zigbee2MQTT 2.14.4 is the latest release (1 Dec 2026). Itead's latest official Dongle-E firmware is v7.4.4, which is installed. Z2M's adapter page advises 7.4.4 or newer from Itead's repository. Newer firmware for this dongle exists only as community builds. Not verifiable from here: whether the installed 7.4.4 is Itead's build or a community build of the same version (both report "7.4.4 [GA] build 0"). |
| Command-delivery watchdog | New automation, see below. |
| Command-path canary | New automation, see below. |
| Restart script and notification button | New script and automation, see below. |
| Leftover Z2M group removed | Group 1 `TRV_Lounge` (the two lounge TRVs, from an early grouping attempt; no HA entity used it). Confirmed gone in the Z2M Groups page. |

## How it works

### 1. Command-delivery watchdog

`automation.heating_command_delivery_watchdog` (file `automation_heating_command_delivery_watchdog.yaml`)

- Triggers on every HA service call of these kinds:
  - `climate.set_temperature` to a Z2M climate entity (Thermostat Pro Timeline, frost boost)
  - `number.set_value` to a TRV setpoint number (lounge gentle path)
  - `mqtt.publish` to `zigbee2mqtt/SLR2_Boiler/set` with a heat setpoint (frost boost), or to `zigbee2mqtt/SLR2_Boiler/water/set` with a water mode (hot-water schedule)
- Records each target device's value at the moment of the command, waits 10 minutes, then reads it again.
- Alerts only if the device still shows its value from **before** the command (nothing happened), or is unavailable. A different value means someone changed it locally (SLT3 or a TRV head), and that is ignored, so local control is never treated as a fault.
- Tolerance 0.3 °C, so the TRVs' 0.5 °C rounding does not cause false alarms.
- Alert: phone push (with a **Restart Zigbee2MQTT** button) plus an HA notification, naming the devices and the time sent.
- Notify only. It never re-sends or restarts anything.

### 2. Command-path canary

`automation.heating_zigbee_command_path_canary` (file `automation_heating_zigbee_command_path_canary.yaml`)

- Proves the HA → MQTT → Z2M → dongle → TRV path is working, even when no heating command is due.
- Writes the **Bedroom Main TRV's max heat setpoint limit** from 32 to 31.5 °C, checks the TRV reports it, then writes 32 back and checks again (5 min timeout for each step).
- Why that setting: nothing else writes it, so it cannot collide with Thermostat Pro Timeline; it moves no valve; and if it ever got stuck at 31.5 °C it would have no effect, because schedules never exceed 20.5 °C. Bedroom Main was chosen to keep it clear of the conservatory frost protection.
- Sent by MQTT, so the watchdog ignores it.
- Runs:
  - 5 minutes after every HA start (covers Core updates)
  - 2 minutes after the Z2M bridge reconnects (covers Z2M restarts and updates)
  - every 3 hours at 17 minutes past (00:17, 03:17 …)
- On failure: phone push (with the **Restart Zigbee2MQTT** button) plus an HA notification. If the failure follows a Z2M restart, the message says a restart has not fixed it and the next step is a system reboot.
- On a pass after a Z2M reconnect: push "Zigbee2MQTT back online". Other passes are written to the logbook only.

### 3. Restart script

`script.restart_zigbee2mqtt` (file `script_restart_zigbee2mqtt.yaml`)

- Restarts the Zigbee2MQTT app through HA's Supervisor (`hassio.app_restart`, app `45df7312_zigbee2mqtt`).
- Deliberately not Z2M's own restart button (`button.zigbee2mqtt_bridge_restart`): that sends the request to Z2M over MQTT, which may not get through if MQTT delivery to Z2M is the fault.
- Waits up to 5 minutes for `binary_sensor.zigbee2mqtt_bridge_connection_state` to be on. If it isn't, pushes "Zigbee2MQTT did not come back" with the next step.
- Once Z2M is back, the canary runs 2 minutes later and reports the result.

### 4. Restart button on alerts

`automation.heating_restart_zigbee2mqtt_from_notification` (file `automation_heating_restart_zigbee2mqtt_from_notification.yaml`)

- Runs the restart script when the **Restart Zigbee2MQTT** button (action `RESTART_Z2M`) is tapped on a watchdog or canary alert.
- Failure alerts are set `sticky`, so tapping the message text (which opens the HA app) does not dismiss them. They can still be swiped away.

All phone alerts go to `notify.mobile_app_pixel_7_pro`.

## Recovery procedure

When an alert arrives:

1. **Restart Zigbee2MQTT.** Expand the alert and tap **Restart Zigbee2MQTT** (tap the button, not the message text). Alternatives: run `script.restart_zigbee2mqtt` from Settings → Automations & scenes → Scripts, or Settings → Apps → Zigbee2MQTT → Restart. All work remotely through Tailscale.
2. **Wait for the result** (about 2–3 minutes): "Zigbee2MQTT back online" means commands are getting through again. "Zigbee commands not getting through" after a restart means the restart did not fix it.
3. **If a restart didn't fix it:** reboot the HA system (Settings → System → Restart → Reboot system). Untested: whether this resets the USB dongle passed through from Proxmox.
4. **Last resort, on site:** unplug and replug the dongle; or roll back to the `ezsp` driver (app option `serial.adapter: ezsp`, restart Z2M); or restore backup `71fef88b`.

Throughout, **the SLT3 works locally**, so heating and hot water can be controlled at the thermostat while Z2M is down.

Side effect of any Z2M restart: Thermostat Pro Timeline re-applies the current block, which overwrites anything set by hand at the SLT3 or a TRV head.

## Tests done on 12 Dec 2026

| Test | Result |
|---|---|
| Watchdog alert logic, fed four cases (command lost, delivered, local change, hot water stuck) | Correct result for each |
| Watchdog sees Thermostat Pro Timeline and hot-water commands | Yes: the 16:30 block (7 devices) and the 17:30 hot-water ON were each checked and found delivered |
| Watchdog ignores its own test traffic and the canary | Yes |
| Canary, live | PASS at 14:31 and 14:40 (old setpoint version), 15:17, 15:26 and 18:17 (max-limit version). The TRV write took about 5 s to come back; the restore about 0.5 s. |
| Phone notification reaches the Pixel | Yes |
| Notification button reaches HA | Yes (15:24:25, test action) |
| End-to-end: tap Restart → Z2M restart → back online → canary → push | Yes. Tap 15:24:36, Z2M up 15:24:43, script done 15:24:59, canary PASS 15:26:43, "back online" push received |

## Known limitations

- **Notify only.** Nothing restarts automatically. Deliberate: an automatic restart would make Thermostat Pro Timeline overwrite a change someone has just made at the SLT3.
- **Pending watchdog checks are lost if the watchdog is edited or HA restarts** during their 10-minute wait. Seen on 12 Dec: checks started 15:22–15:24 were cancelled at 15:30:53 when the watchdog was edited. The canary's post-restart run partly covers this.
- The watchdog only checks when HA sends a command. Quiet-period failures are caught by the canary within 3 hours.
- A canary pass relies on Z2M reporting the new value only after the TRV confirms it. Supporting evidence, not proof: the ~5 s round trip, and on 9–11 Dec failed commands left reported values unchanged.
- The "back online" push also appears after an HA restart or update, because the bridge connection sensor drops and returns then too.
- Alerts go to one phone only.

## Open items

1. **Route errors in the Z2M log.** Since the switch to `ember`, Z2M logs `ROUTE_ERROR_MANY_TO_ONE_ROUTE_FAILURE` at info level: a message travelling back to the coordinator hit a broken link and the coordinator re-discovers routes. At first these were for the SLR2 only (4 between 14:38 and 15:26). By 18:24 there were at least 30 since 15:54, across the SLR2 (the only router) and most TRVs (Lounge Wall, Bedroom Main, Bedroom A, Bedroom W, Conservatory TV, Conservatory Door), plus one `ROUTE_ERROR_INDIRECT_TRANSACTION_EXPIRY` for Bedroom S (16:47). Every command checked by the watchdog and every canary run since has succeeded. Not known: whether these also happened under `ezsp`, which did not log them. To check: trend over a few days; dongle placement and USB extension; the 2.4 GHz Wi-Fi channel versus Zigbee channel 11. Related upstream report with the same dongle and driver, but with adapter crashes (not seen here): Koenkk/zigbee2mqtt#33609 (Z2M 2.14.3, firmware 8.0.2).
2. **SLT3 fallback test.** Not yet proven that the SLT3 controls the receiver with Z2M fully stopped. Test: stop Z2M, change the hall at the SLT3, listen for the boiler; the canary should also alert.
3. **SLT3 legacy hot-water schedule.** Still on the thermostat from before HA. No sign it acts while the water hold is on. Read its times; then delete it or set it to match HA's times as a fallback.
4. **Overnight boiler stop, Wed 23:47–Thu 06:04.** Unexplained; parked.
5. **Not built:** Z2M memory monitoring/alert; raising Z2M log level for incoming MQTT and the adapter, so a future fault shows where commands stop.

## Files

| File | Restores |
|---|---|
| `automation_heating_command_delivery_watchdog.yaml` | Watchdog |
| `automation_heating_zigbee_command_path_canary.yaml` | Canary |
| `automation_heating_restart_zigbee2mqtt_from_notification.yaml` | Notification button handler |
| `script_restart_zigbee2mqtt.yaml` | Restart script (script id `restart_zigbee2mqtt`) |

To restore: create a new automation or script, switch the editor to YAML mode, and paste the file's contents.

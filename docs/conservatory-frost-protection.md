# Conservatory frost protection

| | |
|---|---|
| Revision | 1 |
| Date | 12 Dec 2026 |
| System | Home Assistant (heating via Zigbee2MQTT: Hive SLR2 receiver, SLT3 hall thermostat, Hive TRVs) |
| Automations | `automation.conservatory_frost_protection_overnight_heating_boost` (alias *Conservatory frost protection — heating boost*)<br>`automation.conservatory_frost_check_07_40_push` (alias *Conservatory frost check — 07:40 push*) |

## 1. Purpose

The conservatory is not in regular use and its two TRVs sit at a 6 °C setback all the time. In cold spells the room drops below that (it reached below 7 °C overnight in November, which prompted this). The automation fires the boiler and opens the conservatory radiator valves long enough to get warm water through the conservatory radiators and pipework, so that nothing in that circuit is at risk of freezing.

The protection is driven by the **TRV sensors**, not by room air temperature. The reasoning is that a TRV sensor rising by about 1 °C shows that hot water has reached that radiator valve. See section 6 for what the data does and does not show.

## 2. Entities

| Entity | Role |
|---|---|
| `climate.0x14b457fffebaf199` | Conservatory TV-side TRV (*TRV_Conservatory_TV*) |
| `climate.0x14b457fffeb93422` | Conservatory door-side TRV (*TRV_Conservatory_Door*) |
| `climate.0x001e5e0902486a8d_heat` | SLR2 heating channel (hall setpoint) |
| `zigbee2mqtt/SLR2_Boiler/set` | MQTT topic used to put the SLR2 into and out of boost |
| `input_boolean.frost_protection_boost_active` | On while a boost is running |
| `input_boolean.frost_protection_tpt_pause` | Pauses Thermostat Pro Timeline (TPT) during a boost |
| `binary_sensor.thermostat_pro_pause_frost_boost` | Template helper mirroring the pause boolean; set as TPT's pause sensor |
| `sensor.frost_boost_count_24h` | History stats: number of boosts in the last 24 h (rolling) |
| `sensor.frost_boost_time_24h` | History stats: hours of boost in the last 24 h (rolling) |
| `notify.mobile_app_pixel_7_pro` | Paul's phone, for the 07:40 pushes |
| `weather.met_office_warrington`, `weather.tomorrow_io_home_daily` | Hourly forecasts used for the daytime warning |
| `sensor.0xf044d3fffeb9e38c_temperature` | SONOFF SNZB-02P room sensor in the conservatory (not used by the automation; used for analysis) |

## 3. Frost protection boost

### 3.1 Start

A boost starts at **any time of day** when no boost is already running and either:

- either conservatory TRV reads **below 6.0 °C for 10 minutes**, or
- the **30-minute check** (time pattern `/30`) finds either TRV already below 6.0 °C.

The 30-minute check catches cases where the 10-minute trigger was missed, for example a reading that was already below 6.0 °C when HA restarted.

Note: HA rounds the TRV `current_temperature` attribute to 0.1 °C (the raw sensor reads 9.14, the attribute 9.1). In practice the start acts at a raw reading below 5.95 °C, and the stop at 6.95 °C or above.

### 3.2 Boost actions

1. Turn on `input_boolean.frost_protection_tpt_pause`, which pauses Thermostat Pro so no schedule block can override the boost.
2. Publish to `zigbee2mqtt/SLR2_Boiler/set`: `system_mode_heat: emergency_heating`, setpoint 22 °C, hold on, hold duration 120 min.
3. Set both conservatory TRVs to **12 °C** so their valves actually open. At a 6 °C setpoint with the room just below it, they only asked for 1–8 % (16 Nov). At 12 °C they open to about 91 %.
4. Turn on `input_boolean.frost_protection_boost_active`.
5. Write a **BOOST START** logbook entry: what triggered it, both TRV temperatures, outside, garage and the hall setpoint before the boost.

While a boost is active, the 30-minute check re-sends steps 1–3.

### 3.3 Stop

The boost stops when **either** conservatory TRV reads **7.0 °C or more** (the 30-minute check also tests this):

1. Record which TRV triggered the stop and both TRV temperatures at that moment.
2. Publish to the SLR2: `system_mode_heat: heat`, hold on, hold duration 0 (leave boost). No setpoint is sent with the mode change; on 14 Nov the SLR2 ignored one sent that way.
3. Wait 10 s, then turn off the boost flag and the TPT pause. Thermostat Pro then re-applies the **current** scheduled setpoint to every room, hall and conservatory included. Nothing is memorised at boost start, so nothing can go stale if a schedule block changes during the boost.
4. After 60 s, if the hall is still at 22 °C or either conservatory TRV is still at 12 °C, pulse the pause once more so Thermostat Pro re-applies.
5. Write a **BOOST END** logbook entry: what stopped it, both TRV temperatures at the stop, start time, run time, and the setpoints Thermostat Pro put back.

### 3.4 Fail-safes

- The 120-minute SLR2 hold ends the boost on the receiver itself if HA stops. In normal running the hold is re-sent every 30 minutes. That this restarts the SLR2's 120-minute countdown has **not** been confirmed.
- If the TPT pause is ever on with no boost active, the 30-minute check releases it and logs that it did.

### 3.5 Design decisions

| Date | Decision |
|---|---|
| 14 Nov 2026 | Stop on **either** TRV ≥ 7.0 °C (previously both) to cut overrun. Holding off changing the 7.0 °C limit until the TRV vs DS18B20 comparison data is in. |
| 14 Nov 2026 | After a boost, return to the **currently scheduled** settings, not values memorised at boost start. |
| 16 Nov 2026 | Set the conservatory TRVs to 12 °C during a boost so the valves open. |
| 12 Dec 2026 | Start is **time-agnostic**. The original 22:00–07:00 start window and the 22:02 check were removed. A 10-minute TPT pause during the day is acceptable. |
| 12 Dec 2026 | If the boiler is already firing for the schedule when a boost starts, the **full boost still runs** (hall held at 22 °C for the boost, TPT paused). Rejected alternative: skip the SLR2 boost and only open the conservatory TRVs, because the boiler could then stop mid-boost when the hall reaches its setpoint. |

The 12 Dec boiler-firing decision is also recorded in the automation's description.

## 4. 07:40 pushes

`automation.conservatory_frost_check_07_40_push` runs daily at 07:40 and sends up to two independent pushes. Each has its own notification tag, so each day's push replaces the previous day's on the phone. Each push is also written to the logbook.

| Push | Title | Content | Sent when |
|---|---|---|---|
| 1 | *Frost protection — last 24 h* | Boost count and total minutes from the two history stats sensors; notes if a boost is running | At least one boost in the last 24 h, or one running now |
| 2 | *Daytime frost risk 08:30–16:30* | Lowest forecast outside temperature in the window, its time and source; prompt to keep window opening short | That low is **1.0 °C or below**, or no forecast could be read |

Push 2 takes the lowest value across both weather integrations, using the hourly forecast hours starting 08:00 to 16:00 (which together cover 08:30–16:30). The 1 °C threshold is a starting point. It is based on two cold spells in the first ten days of data (section 6) and is only a warning that the frost boost could fire during the day.

On a morning with no boosts and no forecast risk, nothing is sent.

## 5. Interaction with the heating schedule

- Thermostat Pro is paused for the length of a boost, so schedule changes in any room are delayed until the boost ends. Last night's boosts each ran for about 10 minutes.
- The hall setpoint is held at 22 °C during a boost, so the boiler fires whatever the hall schedule is.
- Hot water is on the native HA schedule helper, not Thermostat Pro, and is not paused. If hot water is heating at the same time, both zone valves are open (S-plan) and the boiler's output is shared.

## 6. Observed behaviour (11–12 Dec 2026)

Three boosts overnight, outside temperature between −0.3 and 1 °C:

| Boost | Started by | Run time | TV TRV at start → stop |
|---|---|---|---|
| 00:27–00:37 | TV TRV below 6.0 °C for 10 min | 10 min | 5.9 → 7.0 °C |
| 03:30–03:39 | 30-minute check | 10 min | 5.9 → 7.0 °C |
| 06:13–06:23 | TV TRV below 6.0 °C for 10 min | 10 min | 5.8 → 7.0 °C |

Boiler flow and return (emonPi DS18B20s at the boiler), consistent across all three:

- Flow reached about 30 °C at 1 min, 40 °C at 4 min, 50 °C at 6.5 min and about 55 °C at the stop.
- Return started a steady rise about 3 min after firing, was about 12 °C above its starting value at the stop, and peaked at 34–35 °C about 3 min after the stop. Lowest return seen: 16.6 °C.

Conservatory TRVs:

- Both valves reported 91 % open about 2.5–3 min after each boost started (the TRVs pick up the new setpoint when they next wake) and closed about 3 min after it ended. The conservatory therefore gets flow for about the last 7 min of firing plus residual circulation.
- TV TRV sensor started rising about 2 min after its valve opened.
- Door TRV sensor only started rising 8–9 min after its valve opened, and in every boost after the boiler had stopped. It then rose 1.0–1.3 °C on residual heat. The stop condition uses the faster TV side.

Room air (SONOFF sensor):

- Flat during each boost; rose only after it ended, peaking at 6.9 / 6.5 / 6.5 °C 17–20 min later, then fell back to about 4.8–4.9 °C within about 2.5 h. Lowest overnight: 4.8 °C.
- At rest the TV TRV read about 0.7–1.0 °C above the air sensor.

Caveats:

- Boiler return is a **mixed** return. Bedroom Main (99–100 % demand) and Bedroom A (about 90 %) were also open during all three boosts, so the return figures show the system came back warm, not the conservatory leg specifically.
- Daytime gap before the 12 Dec change: on 3 Dec the TV TRV read 5.93 °C from 09:07 to 10:03 (outside about 0 °C after a −0.4 °C night) and no boost could start because of the old overnight-only window.

## 7. Open items

- **Door-side radiator lag.** Its valve sensor only warms after the boiler stops. A DS18B20 on the door radiator's return tail (lockshield side) would show directly whether its contents and return pipe get properly warm in a 10-minute boost.
- **7.0 °C stop limit.** Review once the TRV vs DS18B20 comparison data is in.
- **SLR2 hold re-send.** Confirm that re-sending the 120-minute hold restarts the countdown.
- **Push 2 threshold.** Tune the 1 °C figure as more cold-weather data comes in.
- **Log retention.** Logbook entries are kept about 10 days (history currently starts 3 Dec). The 07:40 push and the 24 h sensors are the longer-term record unless something more is added.
- **Tidy-up.** `automation.temp_conservatory_trv_boost_back_off_at_6_5degc_16_nov` (off, one-off from 16 Nov) and `input_number.frost_protection_saved_slt3_setpoint` (from the old memorise-and-restore approach) are no longer used by the frost automation. Check nothing else uses the input_number before deleting either.

## Revision history

| Rev | Date | Change |
|---|---|---|
| 1 | 12 Dec 2026 | First issue. Covers the time-agnostic start, corrected BOOST END logging, and the new 07:40 pushes. |

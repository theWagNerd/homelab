# TRV overrun setback: rationale, tests and plan

Status (13 Dec 2026): **monitoring is live; the setback automation is not built yet.**
Nothing described under "Proposed design" exists in Home Assistant yet.

This note records why room temperatures overrun the scheduled setpoint, what was
measured on 12–13 Dec 2026, the tests run on the Study TRV on the evening of
13 Dec, and the plan for an automation that forces TRVs to close in time.

## 1. The problem

Rooms keep heating well past their setpoint once the TRV is satisfied.

| Room / block | Effective target | Peak reading | Overrun vs effective target | Notes |
|---|---|---|---|---|
| Lounge wall, 12 Dec 16:30 block | 17.5 | 19.77 | +2.27 | +0.8 of it after the valve reached 1% |
| Lounge window, 12 Dec 16:30 block | 16.5 | 18.95 | +2.45 | +1.45 of it after the valve reached 1% |
| Study, Sat 12 Dec evening | 19.0 | 20.6 (20:26) | +1.6 | Satisfied at 18:24 (18.9), still rising |
| Study, Sun 13 Dec morning | 19.0 | 20.1 (09:59) | ≥ +1.1 | Stopped only by the hall setback at 10:00 |

Readings are the TRV's own sensor (at the radiator). Effective target = TRV setpoint
+ the TRV's `regulation_setpoint_offset` (see §3).

The lounge figures were taken while the TRVs closed on their own (slowly), so the
"after closing" part mixes residual radiator heat with continued flow. They are not
clean residual measurements.

## 2. Two components of overrun

1. **Slow closure.** When the TRV reaches its effective target it reports *satisfied*
   (`running_state` idle) immediately, but the valve opening (`pi_heating_demand`)
   only winds down slowly. On 13 Dec the Study valve held ~90% for 22 minutes after
   satisfied, then fell at ~1.5%/min. Flow continues through that wind-down, and
   while the hall keeps the boiler firing the room keeps heating.
2. **Residual heat.** Once flow stops, the water and metal in the radiator keep heating
   the room. The size of this rise (called **R** here) depends on radiator thermal
   mass and water temperature at closure, room heat capacity, and room losses.

An automation can remove (1). It cannot remove (2), but it can allow for it by
starting the closure early.

## 3. Background facts this relies on

- **Hall is the heating master.** The SLT3 (via the SLR2 receiver) decides whether the
  boiler fires for heating. A room whose block starts before the hall's sits with its
  valve open and no heat (Study 06:30 vs hall 07:00 at weekends). A room that is
  satisfied while the hall still calls keeps taking heat for as long as its valve is open.
- **Two setpoint paths on the TRV.** `climate.set_temperature` writes
  `occupied_heating_setpoint` and kicks the valve open. Writing
  `occupied_heating_setpoint_scheduled` (the "gentle" path) does not. All TRV rooms except
  the conservatory now follow the schedule through `input_number.<room>_setpoint` helpers
  and the automation *Heating TRVs: follow schedule setpoint (gentle path)*, which
  re-asserts the helper value on every helper change and every :00/:30.
- **Regulation setpoint offset** (13 Dec): Study −0.5, Bedroom Main 0, Bedroom S −0.5,
  Bedroom W 0, Bedroom A 0, Lounge wall −1.0, Lounge window −2.0.
- **Dead band (opening).** No opening at shortfalls of 0.1, 0.3, 0.4; opening at 0.6 and
  0.9. On 13 Dec 20:04 the Study reopened at a shortfall of 0.46.
- **Closing tail.** Left alone, valves reach 1% only at about effective target +1.0 to +1.5.
  A closed TRV reports 1%, not 0.
- **Gentle path opening.** The Study opened from 10% to 90% over ~40 minutes
  (~2%/min) at the 16:30 block start on 13 Dec.

### Flow temperature and hot water

On the morning of 13 Dec the Study warmed at ~2.4 °C/h with heating only (07:00–08:00)
and ~0.6 °C/h after the hot water came on at 08:00, with the valve at 96–97% throughout.
Boiler flow dipped from ~62 to ~54 °C at 08:00 and recovered to 56–59 °C; flow−return
delta rose from ~11 to ~15. There is no flow meter, so the split between the radiator
circuit and the cylinder coil is not measured. Part of the slowdown would also happen
anyway as the room approached target (losses rise). Any overrun comparison should
record hot-water overlap and flow temperature.

## 4. Tests on the Study TRV, 13 Dec 2026 evening

Conditions: outside ~7.5–8 °C, Study scheduled setpoint 19.5, offset −0.5, so effective
target 19.0. Hall calling for heat throughout tests 1 and 3 and at the start of test 2;
hot water calling 17:30–~19:00.

Baseline (no intervention): satisfied at 17:24:49 (18.9). Valve held ~90% until 17:46,
then fell ~1.5%/min (88 → 62 by 18:04). Reading reached 19.93 by 18:04.

| Test | Time | Setpoint written | Reading at write | Reading above new effective target | Valve at write | Result |
|---|---|---|---|---|---|---|
| 1 (−2 via helper) | 18:05:31 | 17.5 | 19.93 | +2.9 | 62% | 60% → **1% by 18:07:49** (~2¼ min) |
| 2 (−1, gentle setpoint) | 20:13:49 | 18.5 | 19.02 | +1.0 | 21% | 21% → 9% in 3 min, then **held 9–10%** for 13 min |
| 3 (gentle setpoint) | 20:51:40 | 18.5 | 19.75 | +1.75 | 9% | 9% → **1% at 20:53:51** (~2 min) |

Residual rise after forced closure:

| Test | Reading when valve reached 1% | Peak after | R |
|---|---|---|---|
| 1 | 19.93 | 20.04 (18:24:49, ~17 min later) | +0.11 |
| 3 | 19.86 | 19.98 (20:56:49) | +0.12 |

After each setpoint was restored (by the gentle-path automation at the next :00/:30, or
the helper reset at 19:07), the valve stayed at 1% because the reading was above the
effective target.

The Study cooled at ~0.9 °C/h with the valve shut and the boiler off for heating
(20.04 at 18:24 → 18.54 at 20:04).

## 5. Learnings

1. **Forced closure is fast.** Lowering the setpoint enough closes the valve in about two
   minutes. The overrun comes from the TRV's slow wind-down after satisfied, not from slow
   valve travel.
2. **What closes the valve is the distance between the reading and the effective target,
   not the size of the reduction.** The same 18.5 setpoint held the valve at 9% at +1.0 and
   closed it at +1.75. For the Study the threshold lies between +1.0 and +1.75. This is
   three tests on one TRV, so the figure is provisional.
3. **This matches the closing tail** seen earlier (1% only at about +1.0 to +1.5).
4. **Residual heat in the Study is small (~0.1 °C)** and was consistent across two tests.
   Other rooms are likely to differ; the lounge needs clean measurements.
5. **Applying the reduction at "satisfied" would have held the Study near target.** From
   test 1: had the reduction been applied at 17:24 (18.9), the Study would have peaked at
   about 19.0–19.1 instead of ~20 (inference from one test).
6. **Overrun must be measured against the scheduled setpoint**, not the TRV's current
   setpoint, otherwise any reduction distorts the figures. Test 1 wrote the helper itself
   and briefly corrupted the Study block peak and hot-water counter; the monitoring was
   changed to use the scheduled helper (see §7).

## 6. Proposed design (not built)

### Per-room parameters

| Parameter | Purpose | Study (provisional) |
|---|---|---|
| **Margin** | How far below the reading the effective target must go to force a prompt close | 1.75 (closes); 1.0 does not |
| **R (residual rise)** | How much the room still rises after closure; sets how early to trigger | 0.1 |
| **Release** | When to restore the scheduled setpoint | Reading falls back to scheduled effective target, or block end |

### Logic

- **Trigger:** reading ≥ scheduled effective target − R, while the room's block is active.
  Initially "TRV satisfied" can serve as the trigger for rooms with small R.
- **Setpoint:** `TRV setpoint = floor_0.5(reading − margin − offset)`, so the effective
  target sits at least *margin* below the reading. Rounding down means the actual margin
  is between *margin* and *margin* + 0.5. Computed once when the trigger fires.
- **Limits:** never above the scheduled setpoint, never below the 15 °C setback.
- **Release:** restore the scheduled setpoint when the reading falls back to the scheduled
  effective target, and always at block change.
- **Where it writes:** the TRV's gentle setpoint, never the room's schedule helper, so
  Thermostat Pro Timeline and the monitoring keep the true scheduled value.
- **Integration with the gentle-path automation:** that automation re-asserts the helper
  value every :00/:30, which would undo a reduction. It needs a per-room "reduced setpoint"
  value (or flag) and must write that instead of the helper while a reduction is active.
- **Master switch:** one `input_boolean` that, when turned off, clears all reductions and
  lets the gentle-path automation write the scheduled values straight back. Monitoring
  keeps running.
- **Conservatory:** excluded, as for the gentle path.

### Should R be dynamic?

Probably somewhat. With a fixed boiler flow temperature (CH knob at 12 o'clock, no weather
compensation) the heat stored in a radiator at closure should be similar on mild and cold
evenings, but room losses during the coast scale with (room − outside). On a cold evening
more of the stored heat goes to replacing losses, so R should be smaller and the trigger
can sit closer to target. The size of the effect is unknown. Plan: start with a fixed R per
room, log R with outside temperature, flow temperature and valve % at closure, and only make
R a function of conditions if the data shows it matters. Because the trigger is computed
each time it fires, a formula-based R adapts to each cycle on its own.

## 7. Monitoring already in place (13 Dec)

All read-only with respect to the TRVs. HA backup `e8a63d9d` taken before building.

- **Rate of rise:** derivative helpers `sensor.<room>_temperature_rate` (20-min window) for
  study, bedroom_main, bedroom_s, bedroom_w, bedroom_a, lounge_wall, lounge_window,
  lounge_room; `sensor.hall_temperature_rate` (60-min window, the SLT3 reports 0.1 steps
  only every 5–60 min).
- **Minutes to target:** template sensors `sensor.<room>_minutes_to_target` =
  (scheduled effective target − reading) ÷ rate, only while rising and below target.
- **Block peak overrun:** `input_number.<room>_peak_overrun`, reading − scheduled setpoint,
  reset when the room's schedule helper changes to a block value (> 15).
- **Hot water:** `binary_sensor.hot_water_calling`; `counter.<room>_block_hw_minutes`
  (minutes the hot water called during the room's block; the lounge shares one counter).
- **Automation:** *Heating monitor: block peak overrun and HW minutes*
  (`automation.heating_monitor_track_block_peak_overrun`).
- **Card:** heating dashboard, **Overrun** tab: hall row plus one row per TRV and the lounge
  room sensor, with scheduled vs TRV setpoint, offset, effective target, reading, overrun,
  rate, minutes to target, satisfied, valve %, block peak and hot-water minutes.

The existing `sensor.trv_*_overshoot` sensors (reading − TRV setpoint) are unchanged; the
Room-graphs charts and daily statistics use them.

Added 14 Dec (also read-only):

- **Lounge TRV vs room comparison** (Room graphs tab): `sensor.lounge_trv_average` (plain
  mean of the two TRV readings), `sensor.lounge_trv_weighted_average`
  (w × window + (1 − w) × wall, with w = `input_number.lounge_window_trv_weight`, 0.5 to
  start) and `sensor.lounge_room_minus_trv_weighted_average`, with a 48 h chart. Purpose:
  find out whether a (weighted) TRV average can stand in for the room sensor.

## 7a. Lounge, 14 Dec evening (no intervention)

Setpoint 19.0 from 16:30 (window TRV offset −2.0 → effective 17.0; wall −1.0 → 18.0); hall
calling throughout; hot water from 17:30.

| | Window TRV | Wall TRV | Room sensor |
|---|---|---|---|
| Satisfied | 17:06 at 17.1 | 17:14 at 17.9 | 18.9 / 19.3 at those times |
| Valve wind-down | 60% → 15% (17:00–17:22) | 71% → 20% (17:12–17:42) | |
| Valve 1% | 17:23 | 17:43 | 19.8 / 20.6 at those times |
| Peak | 20.1 (17:56, still rising) | 19.6 | 20.7 (17:48–17:53) |

- The offsets put "satisfied" close to the room reaching 19.0, so the lounge overrun
  (+1.7 on the room sensor) is wind-down, not reading error.
- The room rose ~0.1 after the last valve closed, so the lounge residual may be small;
  not a clean measurement (the window TRV's figure includes heat from the wall radiator).
- Inference: forcing closure ~2 min after each "satisfied" would have stopped flow by
  ~17:16 with the room at ~19.4, so a peak of roughly 19.5–19.7 instead of 20.7.
- The TRV-to-room gap varies with heating state: ~1.4–1.6 °C during heat-up (17:09),
  ~0.3 °C once settled (18:12).
- Unexplained: both TRV readings fell ~0.8 °C between 16:42 and 16:50 while the room sensor
  kept rising; both valves briefly backed off.

## 7b. TRV settings checked 14 Dec

- **Orientation** (`thermostat_orientation`, read back from each TRV): eight were already
  `vertical`; Bedroom A was `horizontal` and was set to `vertical` (confirmed 18:19). All
  tests and data in this note were taken with vertical TRVs (Bedroom A excepted before
  14 Dec 18:19). No orientation test planned for now.
- **Algorithm scale factor:** 1 on all nine, which Z2M and Danfoss describe as the quickest
  (≈5 min setpoint filter time constant). It cannot be used to speed up the wind-down.
- **Load balancing** (`load_balancing_enable`): off on all. Stale `load_room_mean` values
  are present on the lounge wall TRV (315) and conservatory door TRV (3600).
- **Window-open feature:** off on both lounge TRVs, on elsewhere.

## 8. Plan

1. **Collect monitoring data** for several days, weekday and weekend, with and without
   hot-water overlap.
2. **Narrow the Study margin** with a test at about +1.25 to +1.5.
3. **Measure margin and R for every room**, by the same forced-closure test. Lounge
   first: two radiators and the largest past overrun. Decide whether the lounge triggers on
   each TRV, on a (weighted) TRV average, or on the room sensor (see §9).
4. **Add residual logging to the monitoring** (reading at 1%, peak after, R, outside and
   flow temperature, valve % at closure, and whether the hall and the hot water were
   calling at closure, since a boiler stop at the same time would understate R) and an
   "R (last)" column on the card.
5. **Build the setback automation** with the per-room parameters, master switch and
   gentle-path integration above; start with the Study only.
6. **Extend room by room**, then review R against outside temperature after a couple of
   weeks of varied weather.
7. Later: consider a forecast-based trigger (rate of rise, flow and outside temperature
   heat balance per room) for rooms with large R. If the trigger is forecast-based, a hall
   that cycles near its setpoint will make a 20-min rate read low (late rather than early
   trigger); shorten the window or treat the forecast as invalid while the hall is idle, if
   the data shows it matters. A hall reaching temperature before or just after the trigger
   does no harm.
8. **Later stage: Danfoss load balancing** for rooms with two TRVs (lounge, then
   conservatory). Independent of the setback (works inside the TRVs; HA writes the mean
   `load_estimate` to both every ~15 min). Points to handle: the setback must close both
   lounge TRVs together; check conservatory frost protection (boost until either TRV
   ≥ 7.0) against balancing; clear the stale `load_room_mean` values first; confirm the
   Hive firmware acts on it. Measure the lounge without balancing first.

## 9. Open questions

- **Lounge trigger source:** each TRV, a plain or weighted TRV average, or the room sensor.
  Not decided; the comparison in §7 is collecting data, after which the weighting can be
  fitted (separately for heat-up and steady periods).
- **Lounge:** per-TRV or per-room parameters.
- **The 16:42–16:50 dip on 14 Dec** in both lounge TRV readings (cause unknown).

Not pursued: **Better Thermostat** (tried on the lounge in early December and dropped; it
would sit between the schedule and the TRVs, taking over the setpoint writes and the gentle
path, and it addresses the reading gap rather than the wind-down).
- **Whether the margin is common to all TRVs** (same model and firmware) or room-specific.

## 10. Rollback for what exists today

- Disable or delete `automation.heating_monitor_track_block_peak_overrun`.
- Delete the Overrun tab on the heating dashboard.
- Delete the rate, minutes-to-target, peak-overrun and block-HW-minutes helpers, and
  `binary_sensor.hot_water_calling`.
- Delete the lounge comparison sensors, `input_number.lounge_window_trv_weight` and the
  lounge comparison chart on Room graphs.
- The temporary test automation *TEMP Study −1 C closure test (one-shot, 13 Dec)* turned
  itself off after firing; it can be deleted.

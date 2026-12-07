const fs = require('fs');
const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType,
  PageOrientation, AlignmentType, HeadingLevel, BorderStyle, VerticalAlign, Footer, PageNumber } = require('docx');

// status: K = known/working (green), U = unknown/untested (amber), N = known not applicable / no effect (grey)
const COL = { K: '2E7D32', U: 'B26A00', N: '8C8C8C' };
const GROUPS = {
  'Setpoint': 'DCE9F7',
  'Setpoint limits': 'EDE3F5',
  'Heat demand & boiler': 'FDEBD9',
  'External room sensor': 'F8DDE6',
  'Load balancing': 'EFEBE9',
  'Window detection': 'FFF6CC',
  'Adaptation': 'E0F2F1',
  'Mounting': 'E4E8EE',
  'Internal schedule': 'F2EBDD',
  '': 'FFFFFF',
};

// [group, variable, definition, plain English, range & units, on your Hive TRVs, status]
const rows = [
  ['Setpoint', 'occupied_heating_setpoint', '"Temperature setpoint."', 'The target temperature. Sent this way, a raise is treated like turning the dial and the valve jumps open for a while.', '5 to 35 °C', 'Works. Every raise kicks the valve open, even with the reading already above the new setpoint and an offset set (6 Dec 21:00: both lounge TRVs 1% → 9%, decaying about 1% per 10 min).', 'K'],
  ['Setpoint', 'occupied_heating_setpoint_scheduled', '"Scheduled change of the setpoint." "Alternative method for changing the setpoint." "In contrast to occupied heating setpoint it does not trigger an aggressive response from the actuator."', 'The same target, set the gentle way. The valve adjusts gradually, with no kick.', '5 to 35 °C', 'Works, no kick (tested 6 Dec).', 'K'],
  ['Setpoint', 'regulation_setpoint_offset', 'Setpoint offset in 0.1 °C steps.', 'Shifts the target the TRV aims for internally, without changing what is displayed.', '−2.5 to 2.5 °C, steps of 0.1 °C', 'Works (tested 7 Dec). Lounge Window at −1.5 moved both its stop-heating point and its close-to-1% point down by 1.5 °C. Does not change the displayed reading or stop raise kicks. Now Lounge Window −2.0, Lounge Wall −1.5 (7 Dec); Study and Bedroom S −0.5; others 0.', 'K'],
  ['Setpoint', 'algorithm_scale_factor', 'Control aggressiveness, from quick (1) to slow (10).', 'How quickly the TRV reacts to a change. Danfoss: about 5 min at 1, about 80 min at 10.', '1 to 10, no unit', '1 on all except Bedroom S (10). Effect untested.', 'U'],

  ['Setpoint limits', 'max_heat_setpoint_limit', '"Maximum Heating set point limit."', 'The highest target allowed.', '5 to 35 °C', '32 °C on all.', 'K'],
  ['Setpoint limits', 'min_heat_setpoint_limit', '"Minimum Heating set point limit."', 'The lowest target allowed.', '5 to 35 °C', 'Not reported by your TRVs.', 'U'],
  ['Setpoint limits', 'abs_max_heat_setpoint_limit', '"Absolute Maximum Heating Setpoint Limit for the device." "Adjust the \'Max heat setpoint limit\' accordingly."', "The device's built-in ceiling.", '°C (read-only)', '32 °C on all.', 'K'],
  ['Setpoint limits', 'abs_min_heat_setpoint_limit', '"Absolute Minimum Heating Setpoint Limit for the device." "Adjust the \'Min heat setpoint limit\' accordingly."', "The device's built-in floor.", '°C (read-only)', 'Not in Zigbee2MQTT reports; an HA sensor exists for Bedroom Main.', 'U'],

  ['Heat demand & boiler', 'pi_heating_demand', '"Position of the valve (= demanded heat) where 0% is fully closed and 100% is fully open."', 'How far open the TRV says its valve is.', '0 to 100 % (read-only)', 'Works. Lounge pair never below 1%.', 'K'],
  ['Heat demand & boiler', 'running_state', '"Running state based on danfossOutputStatus and danfossHeatRequired."', 'Whether the TRV reports it is heating.', 'idle or heat', 'Shown in HA as heating/idle. Lounge Window switches at its effective target (setpoint + offset). Lounge Wall stayed idle even at 35% demand, so unreliable there.', 'K'],
  ['Heat demand & boiler', 'heat_required', '"Whether or not the unit needs warm water."', 'The TRV asking for heat.', 'true / false (read-only)', 'Reported; always false so far.', 'K'],
  ['Heat demand & boiler', 'heat_available', 'Unclear how it affects operation; when false the device appears not to run motor functions.', 'The controller telling the TRV whether the boiler can supply heat. Danfoss: enables boiler mode, which cuts heat demand once the room exceeds setpoint.', 'true / false (shown as Heat Available / No Heat Available)', '"No Heat Available" on all. Effect untested.', 'U'],
  ['Heat demand & boiler', 'heating_system_mode', '"Heating system type, use `boiler_heating` to improve regulation in boiler setups."', 'Tells the TRV it is on a boiler system so it regulates accordingly.', 'auto_system, boiler_heating, default_heating', 'Not reported by your TRVs.', 'U'],

  ['External room sensor', 'radiator_covered', 'false = Auto Offset Mode (exposed radiators); true = Room Sensor Mode (covered radiators). Only changes how external_measured_room_sensor is used.', 'Tells the TRV how to use an external room reading: as a correction, or as its main sensor.', 'true / false', 'Accepted, no effect (controlled test 5 Dec). Off on all.', 'N'],
  ['External room sensor', 'external_measured_room_sensor', 'External room temperature. Resend at least every 3 h (Auto Offset) or every 30 min, resetting after 35 min (Room Sensor).', 'Feeds a room sensor reading into the TRV.', '−8000 to 3500, in 0.01 °C (2100 = 21 °C; −8000 = off)', 'Accepted, no effect. Cleared to −8000 (off) on all, 6 Dec.', 'N'],

  ['Load balancing', 'load_balancing_enable', 'Standalone or sharing load with other TRVs in the room; if enabled the gateway must update load_room_mean.', 'Sharing the work between two radiators in one room.', 'true / false', 'Off on all. Needs a hub sending updates, which you do not have.', 'N'],
  ['Load balancing', 'load_room_mean', 'Mean radiator load for the room, calculated by the gateway; −8000 means undefined.', 'The room average for load balancing.', '−8000 to 3600, no unit given (−8000 = undefined)', 'Ignored while load balancing is off.', 'N'],
  ['Load balancing', 'load_estimate', 'Estimated load on this radiator (read-only).', "The TRV's own estimate of how hard the radiator works.", '−8000 to 3600, no unit given (read-only)', 'Reported; varies.', 'K'],

  ['Window detection', 'window_open_feature', 'Whether the window-open feature is enabled.', 'Detects a sudden temperature drop and pauses heating.', 'on / off', 'Off on both lounge TRVs and Bedroom S; on elsewhere. Effect untested.', 'U'],
  ['Window detection', 'window_open_internal', 'Internal window-open state (read-only).', "The TRV's own window-detection state.", 'quarantine, closed, hold, open, external_open', 'Reported (closed or quarantine).', 'K'],
  ['Window detection', 'window_open_external', 'Whether a window is open; setting it changes the internal window state and heating demand.', 'Lets a window sensor tell the TRV a window is open.', 'true / false', 'False on all; unused. Effect untested.', 'U'],

  ['Adaptation', 'adaptation_run_status', 'Status of the adaptation run (read-only).', 'Whether the TRV has learned its valve characteristics.', 'none, in_progress, found, lost, lost_in_progress', '"found" on 8; "none" on Bedroom Main.', 'K'],
  ['Adaptation', 'adaptation_run_settings', 'Whether the automatic nightly adaptation run is enabled.', 'Let the TRV relearn the valve automatically at night.', 'true / false', 'Off on all.', 'K'],
  ['Adaptation', 'adaptation_run_control', 'Starts or cancels an adaptation run.', 'Button to start or cancel learning the valve.', 'idle, initiate_adaptation, cancel_adaptation', 'Works (used on Conservatory Door, Nov).', 'K'],

  ['Mounting', 'mounted_mode_active', 'Whether the unit is in mounting mode: false when mounted on a radiator, true after a factory reset when not mounted (read-only).', 'Whether the TRV thinks it is fitted to a valve.', 'true / false (read-only)', 'False (mounted) on all.', 'K'],
  ['Mounting', 'mounted_mode_control', '"Set the unit mounting mode. `false` Go to Mounted Mode or `true` Go to Mounting Mode."', 'A command to retract the pin for fitting, or to finish fitting.', 'true / false', 'True on Study and Bedroom Main; "active" is false on all. Lounge Wall set to false 6 Dec: no mounting-mode change, adaptation still "found", and it still holds open above setpoint. Effect unclear.', 'U'],

  ['Internal schedule', 'programming_operation_mode', '"Controls how programming affects the thermostat."', 'Whether the TRV follows a plain setpoint or its own internal schedule.', 'setpoint, schedule, schedule_with_preheat, eco', 'All on setpoint (Home Assistant schedules).', 'K'],
  ['Internal schedule', 'schedule_sunday … schedule_saturday', 'Daily schedule with up to 6 transitions, e.g. "06:00/21 22:00/17".', "The TRV's built-in weekly schedule.", 'Text: up to 6 HH:MM/°C pairs per day', 'Not used (Thermostat Pro schedules).', 'N'],
  ['Internal schedule', 'preheat_status', 'Whether pre-heating is running in Zigbee Weekly Schedule mode (read-only).', "Start heating early to hit a scheduled time, using the TRV's own schedule.", 'true / false (read-only)', 'Not used (setpoint mode).', 'N'],
  ['Internal schedule', 'preheat_time', 'Timestamp of the scheduled setpoint being pre-heated to (read-only).', 'When the pre-heat is aiming for.', 'Timestamp (read-only)', 'Not used.', 'N'],
  ['Internal schedule', 'day_of_week', 'Day used for exercise runs.', "The TRV clock's day, used for its internal schedule and valve exercise.", 'sunday to saturday, plus away_or_vacation', 'Shows "thursday" on all; irrelevant in setpoint mode.', 'N'],
  ['Internal schedule', 'trigger_time', 'Exercise trigger time; may run early during daylight saving.', 'When the TRV exercises its valve to stop it sticking.', 'HH:MM, or undefined to disable', 'Not reported by your TRVs.', 'U'],

  ['', 'local_temperature', '"Current temperature measured on the device (in °C)."', 'The temperature the TRV measures at the radiator.', '°C (read-only); no range given', 'Works.', 'K'],
  ['', 'system_mode', '"Mode of this device."', 'Heating on or off.', 'heat only', 'Fixed at heat.', 'K'],
  ['', 'setpoint_change_source', 'Read-only.', 'Who last changed the setpoint.', 'manual, schedule, externally', 'Not reported by your TRVs.', 'U'],
  ['', 'system_status_code', '"Diagnostic error codes (e.g. \'invalid_clock_information,low_battery\'). \'ok\' when no errors.."', 'Fault codes.', 'Text: "ok" or a list of codes (read-only)', 'Not reported by your TRVs.', 'U'],
  ['', 'battery', '"Remaining battery in %."', 'Battery level.', '0 to 100 % (read-only)', '33–100 %.', 'K'],
  ['', 'keypad_lockout', '"Enables/disables physical input on the device."', 'Child lock.', 'unlock or lock', 'All unlocked.', 'K'],
  ['', 'thermostat_orientation', '"Thermostat Orientation. This is important for the PID in how it assesses temperature."', 'Whether the TRV is fitted horizontally or vertically; affects how it reads temperature.', 'vertical or horizontal', 'Horizontal on all (reported as thermostat_vertical_orientation).', 'K'],
  ['', 'viewing_direction', '"Viewing/display direction."', 'Flips the display.', 'upside-down or normal', 'Normal on all.', 'K'],
  ['', 'linkquality', 'Not listed on the device page.', 'Zigbee signal strength.', 'Number, no unit', '148–212.', 'K'],
  ['', 'update', 'Not listed on the device page.', 'Firmware version and update status.', 'Version number', '570 on all.', 'K'],
];

// Landscape A4: 16838 x 11906 DXA; margins 720 (0.5 in) -> usable width 15398
const widths = [1450, 2800, 3300, 2900, 2300, 2648];
const TABLE_W = widths.reduce((a, b) => a + b, 0);
const border = { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' };
const borders = { top: border, bottom: border, left: border, right: border };
const FONT = 'Arial';

function cell(text, w, opts = {}) {
  return new TableCell({
    width: { size: w, type: WidthType.DXA },
    borders,
    verticalAlign: VerticalAlign.TOP,
    shading: { type: ShadingType.CLEAR, color: 'auto', fill: opts.fill || 'FFFFFF' },
    margins: { top: 60, bottom: 60, left: 90, right: 90 },
    children: [new Paragraph({ children: [new TextRun({ text, font: opts.mono ? 'Consolas' : FONT, size: opts.size || 17, bold: !!opts.bold, color: opts.color || '000000', italics: !!opts.italics })] })],
  });
}

const header = new TableRow({
  tableHeader: true,
  children: ['Linked group', 'Variable', 'Zigbee2MQTT definition', 'In plain English', 'Range and units', 'On your Hive TRVs']
    .map((h, i) => cell(h, widths[i], { bold: true, fill: '404040', color: 'FFFFFF', size: 18 })),
});

const bodyRows = rows.map(([g, v, d, p, r, a, s]) => {
  const fill = GROUPS[g];
  const color = COL[s];
  return new TableRow({
    cantSplit: true,
    children: [
      cell(g || '—', widths[0], { fill, color: '404040', bold: !!g }),
      cell(v, widths[1], { fill, color, mono: true, bold: true }),
      cell(d, widths[2], { fill, color }),
      cell(p, widths[3], { fill, color }),
      cell(r, widths[4], { fill, color }),
      cell(a, widths[5], { fill, color }),
    ],
  });
});

const table = new Table({ width: { size: TABLE_W, type: WidthType.DXA }, columnWidths: widths, rows: [header, ...bodyRows] });

function p(text, opts = {}) {
  return new Paragraph({ keepNext: !!opts.bold, spacing: { after: opts.after ?? 80 }, children: [new TextRun({ text, font: FONT, size: opts.size || 20, bold: !!opts.bold, color: opts.color || '000000' })] });
}
function keyLine(label, desc, color) {
  return new Paragraph({ spacing: { after: 40 }, children: [
    new TextRun({ text: '■ ', font: FONT, size: 20, color }),
    new TextRun({ text: label + ': ', font: FONT, size: 20, bold: true, color }),
    new TextRun({ text: desc, font: FONT, size: 20 }),
  ] });
}
function groupKey() {
  const names = Object.keys(GROUPS).filter(n => n);
  const w = Math.floor(TABLE_W / names.length);
  const ws = names.map((_, i) => i === names.length - 1 ? TABLE_W - w * (names.length - 1) : w);
  return new Table({ width: { size: TABLE_W, type: WidthType.DXA }, columnWidths: ws,
    rows: [new TableRow({ children: names.map((n, i) => cell(n, ws[i], { fill: GROUPS[n], bold: true, size: 16, color: '404040' })) })] });
}

// ---- Findings section ----
function simpleTable(head, data, ws) {
  const tw = ws.reduce((a, b) => a + b, 0);
  return new Table({ width: { size: tw, type: WidthType.DXA }, columnWidths: ws, rows: [
    new TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, ws[i], { bold: true, fill: '404040', color: 'FFFFFF', size: 18 })) }),
    ...data.map(r => new TableRow({ cantSplit: true, children: r.map((t, i) => cell(t, ws[i], { size: 18, bold: i === 0 })) })),
  ] });
}
function h1(text) { return new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text, font: FONT, size: 26, bold: true })] }); }
function bullet(text) {
  return new Paragraph({ spacing: { after: 60 }, indent: { left: 360, hanging: 240 }, children: [new TextRun({ text: '•  ' + text, font: FONT, size: 19 })] });
}

const offsetTable = simpleTable(
  ['Lounge Window TRV, 16:30 block (setpoint 18 °C)', '6 Dec — offset 0', '7 Dec — offset −1.5 °C'],
  [
    ['TRV reports "idle" (stops heating) at TRV reading', '18.0 °C', '16.6 °C'],
    ['Demand drops sharply to 1% at TRV reading', '19.6 °C (17:29)', '18.1 °C (17:27)'],
    ['Room sensor when TRV reports idle', '19.9 °C', '18.3 °C'],
    ['Room sensor when demand reaches 1%', '21.1 °C', '19.1 °C'],
    ['Peak demand', '72% (16:59)', '73% (17:01)'],
    ['Room at block start / lounge peak', '18.6 °C / 21.5 °C (+3.5)', '17.2 °C / 20.4 °C (+2.4)'],
    ['Boiler run (hall SLT3 to 19.5 °C)', '16:30–17:47', '16:30–18:34'],
  ],
  [6000, 4700, 4698],
);

const findings = [
  h1('Findings, 6–7 December'),
  p('1. The regulation setpoint offset works on firmware 570.', { bold: true, after: 40 }),
  p('Comparing the Lounge Window TRV over two 16:30 blocks, both its stop-heating point and its close-to-1% point moved down by 1.5 °C with a −1.5 °C offset. The offset shifts the target the valve controls to; the reading shown in Home Assistant does not change. Conditions differed (7 Dec started colder and the boiler ran longer), so the room peaks are not a like-for-like comparison.', { size: 19 }),
  offsetTable,
  p('', { after: 60 }),
  p('2. Lounge Wall TRV demand followed setpoint + offset.', { bold: true, after: 40 }),
  p('With −1.0 °C, its demand fell whenever its reading was above 17.0 °C and rose again when it dipped below (7 Dec, 16:38–17:12). Its heating/idle status stayed on idle throughout, so it is not usable for this TRV.', { size: 19 }),
  p('3. Room − TRV gap (how much lower the TRV reads than the room).', { bold: true, after: 40 }),
  bullet('Lounge Window: about +1.4 °C at idle, up to +2.0 °C while heating, +1.0 to +1.3 °C around the point it stops heating.'),
  bullet('Lounge Wall: about +0.5 to +1.4 °C, typically +1.2 to +1.3 °C while heating.'),
  bullet('The gap varies with heating state, so a fixed offset is a compromise. A dynamic offset, adjusted from the room sensor, is possible but not yet built.'),
  p('4. Setpoint raises kick the valve regardless of reading or offset.', { bold: true, after: 40 }),
  p('At 21:00 on 6 Dec the setpoint went from 18 to 18.5 °C while both TRVs already read above it. Both opened from 1% to 9% within two minutes and took over an hour to decay to 3%. With the boiler running for the hall, the lounge rose from 20.3 to 21.8 °C (+3.3 over setpoint). Raises sent through occupied_heating_setpoint_scheduled do not kick (tested 6 Dec).', { size: 19 }),
  p('5. Remaining causes of overshoot.', { bold: true, after: 40 }),
  bullet('Window TRV tail: after reporting idle, its demand took about 20 minutes to fall from 61% to 20% before closing.'),
  bullet('Wall TRV holds a small opening above setpoint (9% falling to 2% over 1.5 h on 7 Dec). Setting mounted_mode_control to false did not change this.'),
  bullet('The boiler follows the hall SLT3, so any lounge valve left open keeps heating the lounge until the hall is satisfied.'),
  bullet('Block raises from Thermostat Pro Timeline use the kicking path.'),
  p('6. Changes in place (7 Dec, 19:23).', { bold: true, after: 40 }),
  bullet('Lounge Window regulation_setpoint_offset −2.0 °C; Lounge Wall −1.5 °C; Lounge Wall mounted_mode_control false.'),
  bullet('Next: compare the 8 Dec 16:30 block; then consider a gentle-path trial (Thermostat Pro writing an input_number, copied to occupied_heating_setpoint_scheduled) on one room.'),
];

// ---- Revision history ----
const REV = '1.1';
const REV_DATE = '7 December 2026';
const historyTable = simpleTable(
  ['Rev', 'Date', 'Amendments'],
  [
    ['1', '6 December 2026', 'First issue.'],
    ['1.1', '7 December 2026',
      'regulation_setpoint_offset: changed from unknown to known (works), with test result and current values. ' +
      'occupied_heating_setpoint: added that raises kick the valve even with the reading above setpoint and an offset set. ' +
      'running_state: updated with Lounge Window and Lounge Wall behaviour. ' +
      'mounted_mode_control: updated for Lounge Wall set to false. ' +
      'Added section "Findings, 6–7 December". Added this history sheet.'],
  ],
  [900, 2200, 12298],
);

const doc = new Document({
  styles: {
    default: { document: { run: { font: FONT, size: 20 } } },
    paragraphStyles: [
      { id: 'Title', name: 'Title', basedOn: 'Normal', run: { font: FONT, size: 36, bold: true }, paragraph: { spacing: { before: 0, after: 120 }, keepNext: true } },
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 26, bold: true }, paragraph: { spacing: { before: 200, after: 100 }, keepNext: true, outlineLevel: 0 } },
    ],
  },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838, orientation: PageOrientation.LANDSCAPE }, margin: { top: 720, bottom: 720, left: 720, right: 720 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `Hive TRV Zigbee2MQTT variables — Rev ${REV}, ${REV_DATE} — page `, font: FONT, size: 16, color: '808080' }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16, color: '808080' })] })] }) },
    children: [
      new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: 'Hive TRV (UK7004240) — Zigbee2MQTT variables', font: FONT, size: 36, bold: true })] }),
      p('Values and applicability as reported by the nine TRVs (firmware 570) on 6 December 2026, updated with test results on 7 December 2026. Source of definitions: zigbee2mqtt.io/devices/UK7004240.html. Text in quotation marks is verbatim; other definitions are close paraphrases of that page.', { size: 18 }),
      p(`Revision ${REV}, ${REV_DATE}`, { size: 20, bold: true, after: 60 }),
      h1('History sheet'),
      historyTable,
      new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun({ text: 'Key', font: FONT, size: 26, bold: true })] }),
      p('Text colour — applicability to your Hive TRVs:', { bold: true, size: 20, after: 40 }),
      keyLine('Known', 'working or reported on your TRVs.', COL.K),
      keyLine('Unknown', 'reported but effect untested, or listed by Zigbee2MQTT but not reported by your TRVs.', COL.U),
      keyLine('Not applicable', 'tested with no effect, or not relevant to your setup (no hub, internal schedule unused).', COL.N),
      p('Row shading — variables that work together:', { bold: true, size: 20, after: 60 }),
      groupKey(),
      new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: 'Variables', font: FONT, size: 26, bold: true })] }),
      table,
      ...findings,
    ],
  }],
});

Packer.toBuffer(doc).then(b => { fs.writeFileSync('Hive_TRV_Zigbee_variables.docx', b); console.log('written'); });

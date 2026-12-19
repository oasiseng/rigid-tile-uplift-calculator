// UI regression tests for RigidTileCalculator.jsx (REVIEW 05).
// The component is mounted in jsdom against plain-HTML test doubles (tests/support/ui-stubs.jsx)
// and driven the way a user drives it: type, select, toggle, Calculate. Needs "npm install".
//
//   node --test tests/rigid-tile-calculator.ui.test.mjs
//   RTUC_COMPONENT=/path/RigidTileCalculator.jsx RTUC_LIB=/path/tile-uplift-calculator.js node --test tests/rigid-tile-calculator.ui.test.mjs
//
// REG  = regression test: fails at revision 54f7e9a, passes with the corrected files.
// CTRL = control: passes at both revisions.
// All inputs are synthetic.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mountCalculator, closeDom } from './support/mount.mjs';

after(() => closeDom());

const GCP_ROW = 'Roof Pressure Coeff., GCp';
const KD_ROW = 'Directionality Factor, Kd';

async function withCalculator(fn) {
  const ui = await mountCalculator();
  try {
    await fn(ui);
  } finally {
    await ui.unmount();
  }
}

// Project outside the HVHZ, with a resistance and its source entered. The location and source
// fields do not exist at 54f7e9a and are skipped there.
async function enterResistance(ui, mf) {
  await ui.selectIfPresent('jurisdiction', 'non-hvhz');
  await ui.type('providedResistance', mf);
  await ui.typeIfPresent('resistanceSource', 'synthetic approval, direct deck');
}

// ---------------------------------------------------------------- displayed decision

test('UI-REG-1 baseline 175 mph / 30 ft / C / Zone 3 / 17 x 12 in / CL 0.2 / Mf 27.8 shows 59.80 ft-lbf and Fail', async () => {
  await withCalculator(async (ui) => {
    const form = ui.state();
    assert.deepEqual(
      [form.inputs.windSpeed, form.inputs.meanHeight, form.exposure, form.roofZone, form.inputs.tileLength, form.inputs.tileWidth, form.inputs.liftCoefficient],
      ['175', '30', 'C', '3', '17', '12', '0.2'],
    );
    await enterResistance(ui, '27.8');
    await ui.calculate();
    const s = ui.state();
    assert.equal(s.error, null);
    assert.equal(s.Ma, '59.80 ft-lbf'); // 54f7e9a: 39.94 ft-lbf
    assert.equal(s.decision, 'Fail');
    assert.equal(s.rows[GCP_ROW], '-2.00');
    assert.equal(s.rows[KD_ROW], '0.85');
    assert.equal(s.rows['Provided Resistance, Mf'], '27.80 ft-lbf');
  });
});

test('UI-REG-2 Mf >= Ma with unreviewed inputs shows Review, never Pass', async () => {
  await withCalculator(async (ui) => {
    await ui.select('roofZone', '1');
    await enterResistance(ui, '1000');
    await ui.calculate();
    const s = ui.state();
    assert.equal(s.decision, 'Review'); // 54f7e9a: Pass
    assert.ok(s.flags.includes('GCP_DEFAULT_UNVERIFIED'), `flags shown: ${s.flags}`);
  });
  // Default project location is the HVHZ: RAS 127 governs, so neither Pass nor Fail is shown.
  await withCalculator(async (ui) => {
    await ui.type('providedResistance', '27.8');
    await ui.calculate();
    const s = ui.state();
    assert.equal(s.decision, 'Review'); // 54f7e9a: Fail, labelled as an HVHZ check
    assert.ok(s.flags.includes('HVHZ_RAS127_GOVERNS'), `flags shown: ${s.flags}`);
  });
});

test('UI-REG-3 Mf is not pre-filled: an untouched form gives a moment and no decision', async () => {
  await withCalculator(async (ui) => {
    assert.equal(ui.state().inputs.providedResistance, ''); // 54f7e9a: '27.8'
    await ui.calculate();
    const s = ui.state();
    assert.equal(s.hasCard, true);
    assert.equal(s.decision, null);
    assert.equal(s.rows['Provided Resistance, Mf'], undefined);
  });
});

// ---------------------------------------------------------------- stale state

test('UI-REG-4 a GCp value does not carry across a roof zone change while advanced mode is on', async () => {
  // Zone 1 value must not be used for Zone 3 (54f7e9a: Zone 3 computed with -0.9, Pass).
  await withCalculator(async (ui) => {
    await ui.select('roofZone', '1');
    await ui.toggleAdvanced();
    await ui.select('roofZone', '3');
    assert.equal(Number(ui.state().inputs.gcp), -2);
    await enterResistance(ui, '27.8');
    await ui.calculate();
    const s = ui.state();
    assert.equal(s.rows[GCP_ROW], '-2.00');
    assert.notEqual(s.decision, 'Pass');
  });
  // A typed override must not follow the user to another zone either.
  await withCalculator(async (ui) => {
    await ui.toggleAdvanced();
    await ui.type('gcp', '-3.6');
    await ui.select('roofZone', '1');
    assert.equal(Number(ui.state().inputs.gcp), -0.9);
  });
});

test('UI-REG-5 any edit removes the displayed result and error', async () => {
  await withCalculator(async (ui) => {
    await enterResistance(ui, '27.8');
    const edits = [
      ['wind speed', () => ui.type('windSpeed', '200')],
      ['mean roof height', () => ui.type('meanHeight', '45')],
      ['exposure', () => ui.select('exposure', 'D')],
      ['roof zone', () => ui.select('roofZone', '1')],
      ['tile length', () => ui.type('tileLength', '16')],
      ['exposed width', () => ui.type('tileWidth', '11')],
      ['CL', () => ui.type('liftCoefficient', '0.21')],
      ['Mf', () => ui.type('providedResistance', '30')],
      ['Mf source', () => ui.typeIfPresent('resistanceSource', 'synthetic approval, batten')],
      ['project location', () => ui.selectIfPresent('jurisdiction', 'hvhz')],
      ['advanced switch', () => ui.toggleAdvanced()],
      ['GCp', () => ui.type('gcp', '-3')],
      ['Kd', () => ui.type('kd', '0.9')],
    ];
    for (const [name, edit] of edits) {
      await ui.calculate();
      assert.equal(ui.state().hasCard, true, `no result before editing ${name}: ${ui.state().error}`);
      await edit();
      assert.equal(ui.state().hasCard, false, `result still displayed after editing ${name}`);
    }
  });
  await withCalculator(async (ui) => {
    await ui.type('liftCoefficient', '');
    await ui.calculate();
    assert.match(ui.state().error || '', /Lift coefficient \(CL\) must be a finite number/);
    await ui.type('liftCoefficient', '0.2');
    assert.equal(ui.state().error, null, 'error still displayed after the field was corrected');
  });
});

// ---------------------------------------------------------------- invalid multipliers

test('UI-REG-6 zero, out-of-range or blank multipliers show an error, never a result', async () => {
  const cases = [
    ['CL = 0', false, 'liftCoefficient', '0', /Lift coefficient \(CL\) must be greater than 0/],
    ['CL = -0.2', false, 'liftCoefficient', '-0.2', /Lift coefficient \(CL\) must be greater than 0/],
    ['GCp override = 0', true, 'gcp', '0', /GCp override must be negative/],
    ['GCp override blank', true, 'gcp', '', /GCp override must be a finite number/],
    ['Kd override = 0.01', true, 'kd', '0.01', /Kd override must be between/],
    ['Kd override blank', true, 'kd', '', /Kd override must be a finite number/],
    ['Mf = 0', false, 'providedResistance', '0', /Provided resistance \(Mf\) must be greater than 0/],
  ];
  for (const [name, advanced, field, value, message] of cases) {
    await withCalculator(async (ui) => {
      await enterResistance(ui, '27.8');
      if (advanced) await ui.toggleAdvanced();
      await ui.type(field, value);
      await ui.calculate();
      const s = ui.state();
      assert.equal(s.hasCard, false, `${name}: a result is displayed (decision ${s.decision}, Ma ${s.Ma})`);
      assert.match(s.error || '', message, name);
    });
  }
});

// ---------------------------------------------------------------- controls

test('UI-CTRL-1 blank CL shows the library error and no result', async () => {
  await withCalculator(async (ui) => {
    await ui.type('liftCoefficient', '');
    await ui.calculate();
    const s = ui.state();
    assert.equal(s.hasCard, false);
    assert.match(s.error || '', /Lift coefficient \(CL\) must be a finite number/);
  });
});

test('UI-CTRL-2 Reset restores the initial form and clears the output', async () => {
  await withCalculator(async (ui) => {
    const initial = ui.state();
    await ui.type('windSpeed', '150');
    await ui.select('roofZone', '1');
    await ui.select('exposure', 'D');
    await ui.toggleAdvanced();
    await ui.calculate();
    assert.equal(ui.state().hasCard, true);
    await ui.reset();
    const s = ui.state();
    assert.deepEqual(s.inputs, initial.inputs);
    assert.deepEqual([s.exposure, s.roofZone, s.advanced, s.hasCard, s.error], [initial.exposure, initial.roofZone, false, false, null]);
  });
});

test('UI-CTRL-3 with advanced mode off, GCp follows the roof zone', async () => {
  await withCalculator(async (ui) => {
    for (const [zone, gcp] of [['1', '-0.90'], ['2', '-1.30'], ['3', '-2.00'], ['1', '-0.90']]) {
      await ui.select('roofZone', zone);
      await ui.calculate();
      assert.equal(ui.state().rows[GCP_ROW], gcp, `zone ${zone}`);
    }
  });
});

test('UI-CTRL-4 Kd of 0 shows an error and no result', async () => {
  await withCalculator(async (ui) => {
    await ui.toggleAdvanced();
    await ui.type('kd', '0');
    await ui.calculate();
    const s = ui.state();
    assert.equal(s.hasCard, false);
    assert.match(s.error || '', /Kd/);
  });
});

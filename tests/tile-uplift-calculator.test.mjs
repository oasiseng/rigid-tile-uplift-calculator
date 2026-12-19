// Library regression tests for lib/tile-uplift-calculator.js (REVIEW 05). No dependencies.
//
//   node --test tests/tile-uplift-calculator.test.mjs
//   RTUC_LIB=/path/to/other/tile-uplift-calculator.js node --test tests/tile-uplift-calculator.test.mjs
//
// REG  = regression test: fails at revision 54f7e9a, passes with the corrected library.
// CTRL = control: passes at both revisions.
// All inputs are synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const libPath = path.resolve(process.env.RTUC_LIB || path.join(here, '..', 'lib', 'tile-uplift-calculator.js'));
const lib = await import(pathToFileURL(libPath).href);
const { calculateTileUpliftMoment, calculateKz, calculateVelocityPressure } = lib;

// REVIEW 05 baseline: 175 mph, 30 ft, Exposure C, Zone 3, 17 x 12 in, CL 0.2, Mf 27.8 ft-lbf.
const BASE = Object.freeze({
  Vult: 175,
  h: 30,
  exposure: 'C',
  roofZone: 3,
  tileLengthInches: 17,
  tileWidthInches: 12,
  liftCoefficientCL: 0.2,
  providedResistanceMf: 27.8,
  resistanceSource: 'synthetic approval, direct deck',
  hvhz: false,
});
const run = (patch = {}) => calculateTileUpliftMoment({ ...BASE, ...patch });
const codes = (result) => (result.reviewFlags || []).map((flag) => flag.code);
const near = (actual, expected, label, rel = 1e-12) => {
  assert.equal(typeof actual, 'number', `${label}: not a number`);
  assert.ok(Math.abs(actual - expected) <= rel * Math.max(1, Math.abs(expected)), `${label}: got ${actual}, expected ${expected}`);
};

// Independent arithmetic from the code text, not from the library:
//   FBC-B 8th Ed. (2023) 1609.6.3 Eq. 16-18   Ma = qh Kd CL b L La [1.0 - GCp]
//   ASCE 7 26.10.2                            qh = 0.00256 Kz Kzt Ke V^2
//   Kz = 2.41 (z/zg)^(2/alpha), Exposure C: alpha 9.8, zg 2460 ft   (PE REVIEW: confirm in ASCE 7-22)
const KZ_30_C = 2.41 * Math.pow(30 / 2460, 2 / 9.8); // 0.9805
const QH = 0.00256 * KZ_30_C * 175 * 175; // 76.87 psf
const UNIT = QH * 0.85 * 0.2 * (12 / 12) * (17 / 12) * (0.76 * (17 / 12)); // 19.93 ft-lbf per unit of [1.0 - GCp]

// ---------------------------------------------------------------- Equation 16-18

test('REG-1a Ma follows Equation 16-18, qh*Kd*CL*b*L*La*[1.0 - GCp], in every roof zone', () => {
  for (const roofZone of [1, 2, 3]) {
    const r = run({ roofZone });
    near(r.Ma, r.qh * r.Kd * r.CL * r.b * r.L * r.La * (1.0 - r.GCp), `zone ${roofZone}`);
  }
  // Zone 3 (GCp -2.0) against zone 1 (GCp -0.9): [1 + 2.0] / [1 + 0.9], not 2.0 / 0.9.
  near(run({ roofZone: 3 }).Ma / run({ roofZone: 1 }).Ma, 3.0 / 1.9, 'zone 3 / zone 1');
});

test('REG-1b baseline: Ma = 59.80 ft-lbf (54f7e9a gave 39.94) and Fail against Mf = 27.8', () => {
  const r = run();
  near(r.Ma, UNIT * 3.0, 'Ma zone 3');
  assert.equal(r.Ma.toFixed(2), '59.80');
  assert.equal(r.qh.toFixed(2), '76.87');
  assert.equal(r.result, 'Fail');
  assert.equal(run({ roofZone: 1 }).Ma.toFixed(2), '37.87'); // 54f7e9a: 17.97
  assert.equal(run({ roofZone: 2 }).Ma.toFixed(2), '45.84'); // 54f7e9a: 25.96
});

test('REG-1c a more negative GCp raises Ma, and Ma is never zero or negative', () => {
  const m = [-1.0, -2.0, -3.0].map((gcpOverride) => run({ gcpOverride }).Ma);
  assert.ok(m[0] > 0 && m[1] > m[0] && m[2] > m[1], `Ma for GCp -1/-2/-3: ${m}`);
  near(m[1] / m[0], 3.0 / 2.0, 'GCp -2 against GCp -1');
});

// ---------------------------------------------------------------- CL

test('REG-2 CL of 0, negative, or underflowed to 0 is rejected (54f7e9a: Ma = 0 and Pass, or sign dropped)', () => {
  for (const liftCoefficientCL of [0, -0, -0.2, Number('1e-400')]) {
    assert.throws(() => run({ liftCoefficientCL }), /Lift coefficient \(CL\) must be greater than 0/, `CL ${liftCoefficientCL}`);
  }
});

test('CTRL CL blank (NaN), non-finite or non-numeric is rejected', () => {
  for (const liftCoefficientCL of [NaN, Infinity, -Infinity, undefined, null, '0.2']) {
    assert.throws(() => run({ liftCoefficientCL }), /Lift coefficient \(CL\) must be a finite number/, `CL ${String(liftCoefficientCL)}`);
  }
});

// ---------------------------------------------------------------- GCp override

test('REG-3a GCp override of 0 or positive is rejected (54f7e9a: 0 gave Ma = 0 and Pass)', () => {
  for (const gcpOverride of [0, 0.5, 2.0]) {
    assert.throws(() => run({ gcpOverride }), /GCp override must be negative/, `GCp ${gcpOverride}`);
  }
});

test('REG-3b an invalid GCp override is an error, not a silent return to the zone value', () => {
  for (const gcpOverride of [NaN, Infinity, '-2.0']) {
    assert.throws(() => run({ gcpOverride }), /GCp override must be a finite number/, `GCp ${String(gcpOverride)}`);
  }
});

test('CTRL GCp override omitted: the zone value is used', () => {
  assert.equal(run({ gcpOverride: null }).GCp, -2.0);
  assert.equal(run({ gcpOverride: undefined }).GCp, -2.0);
  assert.equal(run({ roofZone: 1 }).GCp, -0.9);
  assert.equal(run({ roofZone: 2 }).GCp, -1.3);
});

// ---------------------------------------------------------------- Kd override

test('REG-4a an invalid Kd override is an error, not a silent 0.85', () => {
  for (const kdOverride of [NaN, Infinity, '0.85']) {
    assert.throws(() => run({ kdOverride }), /Kd override must be a finite number/, `Kd ${String(kdOverride)}`);
  }
});

test('REG-4b Kd outside 0.85 to 1.0 is rejected (54f7e9a: 0.01 gave Ma = 0.47 and Pass)', () => {
  for (const kdOverride of [0.01, 0.5, 0.84, 1.01, 5]) {
    assert.throws(() => run({ kdOverride }), /Kd override must be between 0\.85 and 1/, `Kd ${kdOverride}`);
  }
});

test('CTRL Kd of 0 or negative is rejected', () => {
  for (const kdOverride of [0, -0.85]) {
    assert.throws(() => run({ kdOverride }), /Kd/, `Kd ${kdOverride}`);
  }
});

test('REG-4c Kd of 0.90 is used and flagged for review; 0.85 is not flagged', () => {
  const r = run({ kdOverride: 0.9 });
  assert.equal(r.Kd, 0.9);
  near(r.Ma, UNIT * 3.0 * (0.9 / 0.85), 'Ma with Kd 0.90');
  assert.ok(codes(r).includes('KD_USER_SPECIFIED'));
  assert.ok(!codes(run({ kdOverride: 0.85 })).includes('KD_USER_SPECIFIED'));
});

// ---------------------------------------------------------------- Mf

test('REG-5 Mf of 0, negative or invalid is an error (54f7e9a: Fail, or silently no decision)', () => {
  for (const providedResistanceMf of [0, -5]) {
    assert.throws(() => run({ providedResistanceMf }), /Provided resistance \(Mf\) must be greater than 0/, `Mf ${providedResistanceMf}`);
  }
  for (const providedResistanceMf of [NaN, Infinity, '27.8']) {
    assert.throws(() => run({ providedResistanceMf }), /Provided resistance \(Mf\) must be a finite number/, `Mf ${String(providedResistanceMf)}`);
  }
});

test('CTRL no Mf: the moment is reported and no decision is made', () => {
  for (const providedResistanceMf of [null, undefined]) {
    const r = run({ providedResistanceMf });
    assert.equal(r.result, null);
    assert.equal(r.Mf, null);
    assert.ok(r.Ma > 0);
  }
});

// ---------------------------------------------------------------- review state

test('REG-6a no Pass while the built-in GCp table is unverified', () => {
  const r = run({ roofZone: 1, providedResistanceMf: 1000 });
  assert.ok(r.Mf >= r.Ma);
  assert.equal(r.result, 'Review'); // 54f7e9a: 'Pass'
  assert.deepEqual(codes(r), ['GCP_DEFAULT_UNVERIFIED']);
  assert.equal(lib.GCP_DEFAULTS_PE_VERIFIED, false, 'revisit this test when a PE verifies the built-in GCp table');
});

test('REG-6b HVHZ project: neither Pass nor Fail, RAS 127 governs', () => {
  const below = run({ hvhz: true }); // Mf 27.8 < Ma
  assert.ok(below.Mf < below.Ma);
  assert.equal(below.result, 'Review');
  assert.ok(codes(below).includes('HVHZ_RAS127_GOVERNS'));
  assert.equal(run({ hvhz: true, providedResistanceMf: 1000 }).result, 'Review');
  assert.ok(codes(run({ hvhz: true, exposure: 'B' })).includes('EXPOSURE_B_IN_HVHZ'));
  assert.ok(!codes(run({ hvhz: false, exposure: 'B' })).includes('EXPOSURE_B_IN_HVHZ'));
});

test('REG-6c HVHZ status omitted is flagged; a non-boolean value is rejected', () => {
  const r = run({ hvhz: null, providedResistanceMf: 1000 });
  assert.ok(codes(r).includes('JURISDICTION_UNSPECIFIED'));
  assert.equal(r.result, 'Review');
  assert.throws(() => run({ hvhz: 'yes' }), /HVHZ status must be true, false, or omitted/);
});

test('REG-6d user-specified GCp and CL are flagged; Fail still reports as Fail', () => {
  const pass = run({ gcpOverride: -3.6, providedResistanceMf: 1000 });
  assert.equal(pass.GCp, -3.6);
  assert.equal(pass.result, 'Review');
  assert.deepEqual(codes(pass), ['GCP_USER_SPECIFIED']);
  assert.equal(run({ gcpOverride: -3.6 }).result, 'Fail');
  assert.ok(codes(run({ liftCoefficientCL: 0.25 })).includes('CL_NOT_CODE_VALUE'));
  assert.ok(!codes(run()).includes('CL_NOT_CODE_VALUE'));
});

test('REG-6e Mf without a recorded source is flagged', () => {
  assert.ok(codes(run({ resistanceSource: '   ' })).includes('MF_SOURCE_NOT_RECORDED'));
  assert.ok(codes(run({ resistanceSource: null })).includes('MF_SOURCE_NOT_RECORDED'));
  assert.ok(!codes(run()).includes('MF_SOURCE_NOT_RECORDED'));
  assert.ok(!codes(run({ providedResistanceMf: null, resistanceSource: '' })).includes('MF_SOURCE_NOT_RECORDED'));
});

test('REG-6f decision table: Pass needs Mf >= Ma and no flag', () => {
  assert.equal(typeof lib.decideResult, 'function');
  const review = [{ code: 'X', level: lib.REVIEW, message: '' }];
  const notApplicable = [{ code: 'Y', level: lib.NOT_APPLICABLE, message: '' }];
  assert.equal(lib.decideResult(10, null, []), null);
  assert.equal(lib.decideResult(10, 20, []), 'Pass');
  assert.equal(lib.decideResult(10, 10, []), 'Pass');
  assert.equal(lib.decideResult(10, 9.99, []), 'Fail');
  assert.equal(lib.decideResult(10, 20, review), 'Review');
  assert.equal(lib.decideResult(10, 5, review), 'Fail');
  assert.equal(lib.decideResult(10, 20, notApplicable), 'Review');
  assert.equal(lib.decideResult(10, 5, notApplicable), 'Review');
});

// ---------------------------------------------------------------- exposure constants

test('REG-7 Kz uses the ASCE 7-22 exposure constants (PE REVIEW: confirm against the standard)', () => {
  near(calculateKz(30, 'C'), KZ_30_C, 'Kz 30 ft C');
  near(calculateKz(30, 'B'), 2.41 * Math.pow(30 / 3280, 2 / 7.5), 'Kz 30 ft B');
  near(calculateKz(30, 'D'), 2.41 * Math.pow(30 / 1935, 2 / 11.5), 'Kz 30 ft D');
  assert.equal(calculateKz(30, 'C').toFixed(4), '0.9805'); // 54f7e9a: 0.9823
  assert.equal(calculateKz(30, 'B').toFixed(4), '0.6892'); // 54f7e9a: 0.7006
  assert.equal(calculateKz(30, 'D').toFixed(4), '1.1676'); // 54f7e9a: 1.1622
  assert.equal(calculateKz(15, 'C').toFixed(4), '0.8512');
  assert.equal(calculateKz(60, 'C').toFixed(4), '1.1295');
});

test('CTRL Kz: 15 ft is used below 15 ft, Kz rises with height, unknown exposure is rejected', () => {
  assert.equal(calculateKz(10, 'C'), calculateKz(15, 'C'));
  assert.ok(calculateKz(60, 'C') > calculateKz(30, 'C') && calculateKz(30, 'C') > calculateKz(15, 'C'));
  assert.ok(calculateKz(30, 'D') > calculateKz(30, 'C') && calculateKz(30, 'C') > calculateKz(30, 'B'));
  for (const exposure of ['E', 'c', '', undefined]) {
    assert.throws(() => calculateKz(30, exposure), /Exposure must be B, C, or D/, `exposure ${String(exposure)}`);
  }
});

// ---------------------------------------------------------------- eligibility

test('REG-8a tile outside the 1609.6.3 size limits: no Pass and no Fail (54f7e9a: 6 x 6 in gave Pass)', () => {
  const small = run({ tileLengthInches: 6, tileWidthInches: 6 });
  assert.equal(small.result, 'Review');
  assert.ok(codes(small).includes('TILE_OUTSIDE_1609_6_3_LIMITS'));
  for (const patch of [{ tileLengthInches: 11.9 }, { tileLengthInches: 21.1 }, { tileWidthInches: 7.9 }, { tileWidthInches: 15.1 }]) {
    assert.ok(codes(run(patch)).includes('TILE_OUTSIDE_1609_6_3_LIMITS'), JSON.stringify(patch));
  }
  for (const patch of [{ tileLengthInches: 12 }, { tileLengthInches: 21 }, { tileWidthInches: 8 }, { tileWidthInches: 15 }]) {
    assert.ok(!codes(run(patch)).includes('TILE_OUTSIDE_1609_6_3_LIMITS'), JSON.stringify(patch));
  }
});

test('REG-8b mean roof height above 60 ft is flagged', () => {
  assert.ok(codes(run({ h: 100 })).includes('HEIGHT_OVER_60FT'));
  assert.ok(!codes(run({ h: 60 })).includes('HEIGHT_OVER_60FT'));
});

test('REG-9 Kzt below 1.0 is rejected; Ke below 1.0 is flagged', () => {
  assert.throws(() => run({ kztOverride: 0.5 }), /Kzt must be 1\.0 or greater/);
  assert.ok(codes(run({ keOverride: 0.9 })).includes('KE_BELOW_1'));
  near(run({ kztOverride: 1.2 }).qh, QH * 1.2, 'qh with Kzt 1.2');
});

// ---------------------------------------------------------------- controls

test('CTRL qh = 0.00256*Kz*Kzt*Ke*V^2, with no Kd inside qh', () => {
  near(calculateVelocityPressure({ Vult: 175, Kz: 1 }), 78.4, 'qh, Kz 1');
  near(calculateVelocityPressure({ Vult: 175, Kz: 1, Kzt: 1.2, Ke: 0.9 }), 78.4 * 1.2 * 0.9, 'qh, Kzt 1.2, Ke 0.9');
  const r = run();
  near(r.qh, 0.00256 * r.Kz * 175 * 175, 'qh from reported Kz');
});

test('CTRL required inputs: non-finite or non-positive values are rejected by name', () => {
  assert.throws(() => run({ Vult: NaN }), /Wind speed \(Vult\) must be a finite number/);
  assert.throws(() => run({ Vult: 0 }), /Wind speed \(Vult\) must be greater than 0/);
  assert.throws(() => run({ h: NaN }), /Mean roof height \(h\) must be a finite number/);
  assert.throws(() => run({ h: -1 }), /Mean roof height \(h\) must be greater than 0/);
  assert.throws(() => run({ tileLengthInches: 0 }), /Tile length must be greater than 0/);
  assert.throws(() => run({ tileWidthInches: NaN }), /Tile width must be a finite number/);
});

test('CTRL roof zone must be 1, 2 or 3', () => {
  for (const roofZone of [0, 4, NaN, undefined]) {
    assert.throws(() => run({ roofZone }), /Roof zone must be 1, 2, or 3/, `zone ${String(roofZone)}`);
  }
});

test('CTRL geometry: inches to feet, and La = 0.76 L', () => {
  const r = run();
  assert.equal(r.b, 1);
  near(r.L, 17 / 12, 'L');
  near(r.La, 0.76 * (17 / 12), 'La');
  assert.equal(r.Kd, 0.85);
  assert.equal(r.CL, 0.2);
});

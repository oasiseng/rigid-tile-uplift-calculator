/**
 * Rigid tile aerodynamic uplift moment calculator.
 *
 * CODE BASIS (text read on ICC Digital Codes, REVIEW 05, 2026-12-18)
 *   Florida Building Code, Building, 8th Edition (2023), Section 1609.6.3, Equation 16-18:
 *
 *       Ma = qh * Kd * CL * b * L * La * [1.0 - GCp]
 *
 *   The first (Jul 2023) and second (Oct 2024) printings carry the same equation and text, and the
 *   9th Edition (2026), effective 2026-12-31, keeps the same section and equation number.
 *   qh is the velocity pressure of ASCE 7 Section 26.10.2, qh = 0.00256 * Kz * Kzt * Ke * V^2 (psf),
 *   with V the ultimate design wind speed, so Ma is a strength-level moment (ft-lbf).
 *   GCp is the roof zone coefficient of ASCE 7 Chapter 30, not adjusted for internal pressure.
 *
 * SCOPE
 *   - Section 1609.6.3 does not apply in the High-Velocity Hurricane Zone (Miami-Dade and Broward):
 *     FBC-B 1601.1 and 1501.1 exceptions. Tile attachment there is checked with RAS 127,
 *     Mr = (Pasd x lambda) - Mg <= Mf, using product approval values (FBC-B 1518.8.5, 1523.6.5.2).
 *     This module does not perform that check; it reports "Review" for HVHZ projects.
 *   - La = 0.76 * L is the moment arm for nail- or screw-fastened tile with the axis of rotation at
 *     the head of the tile (direct deck). It is not valid for tile fastened only along the side or
 *     only by a tail clip, where 1609.6.3 requires testing or a batten-based moment arm.
 *   - Section 1609.6.3 limitations that this module cannot see (single-lap interlocking tile, head
 *     lap, tail thickness, sheathing, underlayment, mortar/adhesive contact area) stay with the user.
 *   - Tornado loads (1609.6.3.1, Risk Category III and IV) are not covered.
 *
 * PE REVIEW (open engineering items; see REVIEW 05)
 *   1. DEFAULT_GCP_BY_ZONE is carried over unchanged from revision 54f7e9a and is NOT verified
 *      against ASCE 7-22 Chapter 30. It takes no roof shape or slope. Results that use it are
 *      reported as "Review", never "Pass", until GCP_DEFAULTS_PE_VERIFIED is set by a PE.
 *   2. EXPOSURE_PARAMS and KZ_COEFFICIENT are the ASCE 7-22 Table 26.11-1 / Table 26.10-1 values as
 *      understood by the reviewer; the standard itself was not accessible. Confirm against the
 *      standard, including supplements and errata.
 *   3. KD_MIN / KD_MAX (0.85 to 1.0) are the reviewer's reading of ASCE 7-22 Table 26.6-1. Confirm.
 *   4. Mf is compared with the strength-level Ma, with no 0.6 ASD factor and no gravity restoring
 *      moment (Mg). Confirm the basis of the product approval value before relying on a result.
 */

/** Wind directionality factor for building components and cladding. */
export const KD_BUILDINGS = 0.85;
/** Admissible range for a user-specified Kd. PE REVIEW item 3. */
export const KD_MIN = 0.85;
export const KD_MAX = 1.0;

/** Lift coefficient for concrete and clay tile unless determined by test (FBC-B 1609.6.3). */
export const CL_CODE_VALUE = 0.2;

/** Point of uplift, as a fraction of tile length from the head of the tile (FBC-B 1609.6.3). */
export const MOMENT_ARM_FACTOR = 0.76;

/**
 * FBC-B 1609.6.3 limitations 5 and 6: length 1.0 to 1.75 ft, exposed width 0.67 to 1.25 ft.
 * Held in inches; 0.67 ft is taken as 8 in.
 */
export const TILE_LIMITS_IN = Object.freeze({
  lengthMin: 12,
  lengthMax: 21,
  exposedWidthMin: 8,
  exposedWidthMax: 15,
});

/**
 * Built-in roof zone coefficients, unchanged from revision 54f7e9a. PE REVIEW item 1.
 */
export const DEFAULT_GCP_BY_ZONE = Object.freeze({
  1: -0.9,
  2: -1.3,
  3: -2.0,
});

/**
 * Set to true only after a PE has verified or replaced DEFAULT_GCP_BY_ZONE against ASCE 7-22
 * Chapter 30 for every roof shape and slope the tool is offered for.
 */
export const GCP_DEFAULTS_PE_VERIFIED = false;

/** Kz = KZ_COEFFICIENT * (z / zg)^(2 / alpha). PE REVIEW item 2. */
const KZ_COEFFICIENT = 2.41;
const EXPOSURE_PARAMS = Object.freeze({
  B: Object.freeze({ alpha: 7.5, zg: 3280 }),
  C: Object.freeze({ alpha: 9.8, zg: 2460 }),
  D: Object.freeze({ alpha: 11.5, zg: 1935 }),
});

export const CODE_BASIS = Object.freeze({
  equation:
    'FBC-B 8th Edition (2023) Section 1609.6.3, Equation 16-18: Ma = qh x Kd x CL x b x L x La x [1.0 - GCp]',
  velocityPressure:
    'ASCE 7-22 Section 26.10.2: qh = 0.00256 x Kz x Kzt x Ke x V^2 (psf), V = ultimate design wind speed',
  demandLevel: 'strength',
  comparison:
    'Mf >= Ma, with Ma at strength level: no 0.6 ASD factor and no gravity restoring moment (Mg) credit.',
});

/** Review flag levels. "not-applicable" withholds Pass and Fail; "review" withholds Pass only. */
export const NOT_APPLICABLE = 'not-applicable';
export const REVIEW = 'review';

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isProvided = (value) => value !== null && value !== undefined;
const fmt = (value) => String(Number(value.toFixed(4)));

function assertFiniteNumber(name, value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${name} must be a finite number.`);
  }
}

function assertPositive(name, value) {
  if (value <= 0) {
    throw new Error(`${name} must be greater than 0.`);
  }
}

/**
 * Velocity pressure exposure coefficient at height h (ft).
 * z is taken as 15 ft below 15 ft and as zg above zg.
 */
export function calculateKz(h, exposure) {
  assertFiniteNumber('Mean roof height (h)', h);
  assertPositive('Mean roof height (h)', h);

  if (typeof exposure !== 'string' || !hasOwn(EXPOSURE_PARAMS, exposure)) {
    throw new Error('Exposure must be B, C, or D.');
  }

  const { alpha, zg } = EXPOSURE_PARAMS[exposure];
  const z = Math.min(Math.max(h, 15), zg);
  return KZ_COEFFICIENT * Math.pow(z / zg, 2 / alpha);
}

/**
 * Velocity pressure qh in psf. Kd is not part of qh; it enters Equation 16-18 directly.
 */
export function calculateVelocityPressure({ Vult, Kz, Kzt = 1.0, Ke = 1.0 }) {
  assertFiniteNumber('Wind speed (Vult)', Vult);
  assertFiniteNumber('Kz', Kz);
  assertFiniteNumber('Kzt', Kzt);
  assertFiniteNumber('Ke', Ke);

  assertPositive('Wind speed (Vult)', Vult);
  assertPositive('Kz', Kz);
  assertPositive('Kzt', Kzt);
  assertPositive('Ke', Ke);

  return 0.00256 * Kz * Kzt * Ke * Math.pow(Vult, 2);
}

/**
 * Decision from demand, resistance and review flags.
 *   null     no resistance given
 *   'Review' a flag says Equation 16-18 does not apply, or Mf >= Ma but an input needs review
 *   'Fail'   Mf < Ma
 *   'Pass'   Mf >= Ma and no review flag
 */
export function decideResult(Ma, Mf, reviewFlags = []) {
  if (!isProvided(Mf)) {
    return null;
  }
  if (reviewFlags.some((flag) => flag.level === NOT_APPLICABLE)) {
    return 'Review';
  }
  if (Mf < Ma) {
    return 'Fail';
  }
  return reviewFlags.length > 0 ? 'Review' : 'Pass';
}

/**
 * Aerodynamic uplift moment on a rigid roof tile, FBC-B 1609.6.3 Equation 16-18.
 *
 * Required: Vult (mph), h (ft), exposure ('B' | 'C' | 'D'), roofZone (1 | 2 | 3),
 *   tileLengthInches, tileWidthInches (EXPOSED width), liftCoefficientCL.
 * Optional: providedResistanceMf (ft-lbf), resistanceSource (text), gcpOverride, kdOverride,
 *   kztOverride, keOverride, hvhz (true | false).
 *
 * An optional value that is given but invalid throws. Nothing falls back to a default silently.
 */
export function calculateTileUpliftMoment({
  Vult,
  h,
  exposure,
  roofZone,
  tileLengthInches,
  tileWidthInches,
  liftCoefficientCL,
  providedResistanceMf = null,
  resistanceSource = null,
  gcpOverride = null,
  kdOverride = null,
  kztOverride = 1.0,
  keOverride = 1.0,
  hvhz = null,
} = {}) {
  assertFiniteNumber('Wind speed (Vult)', Vult);
  assertFiniteNumber('Mean roof height (h)', h);
  assertFiniteNumber('Tile length', tileLengthInches);
  assertFiniteNumber('Tile width', tileWidthInches);
  assertFiniteNumber('Lift coefficient (CL)', liftCoefficientCL);

  assertPositive('Wind speed (Vult)', Vult);
  assertPositive('Mean roof height (h)', h);
  assertPositive('Tile length', tileLengthInches);
  assertPositive('Tile width', tileWidthInches);
  assertPositive('Lift coefficient (CL)', liftCoefficientCL);

  if (!hasOwn(DEFAULT_GCP_BY_ZONE, roofZone)) {
    throw new Error('Roof zone must be 1, 2, or 3.');
  }
  const zone = Number(roofZone);
  const defaultGCp = DEFAULT_GCP_BY_ZONE[roofZone];

  let GCp = defaultGCp;
  let gcpSource = 'zone-default';
  if (isProvided(gcpOverride)) {
    assertFiniteNumber('GCp override', gcpOverride);
    if (gcpOverride >= 0) {
      throw new Error(
        'GCp override must be negative: Equation 16-18 takes the roof uplift coefficient of the zone.'
      );
    }
    if (gcpOverride !== defaultGCp) {
      GCp = gcpOverride;
      gcpSource = 'user';
    }
  }

  let Kd = KD_BUILDINGS;
  let kdSource = 'default';
  if (isProvided(kdOverride)) {
    assertFiniteNumber('Kd override', kdOverride);
    if (kdOverride < KD_MIN || kdOverride > KD_MAX) {
      throw new Error(
        `Kd override must be between ${KD_MIN.toFixed(2)} and ${KD_MAX.toFixed(2)} (0.85 for building components and cladding).`
      );
    }
    if (kdOverride !== KD_BUILDINGS) {
      Kd = kdOverride;
      kdSource = 'user';
    }
  }

  assertFiniteNumber('Kzt', kztOverride);
  assertFiniteNumber('Ke', keOverride);
  if (kztOverride < 1) {
    throw new Error('Kzt must be 1.0 or greater.');
  }
  assertPositive('Ke', keOverride);

  let Mf = null;
  if (isProvided(providedResistanceMf)) {
    assertFiniteNumber('Provided resistance (Mf)', providedResistanceMf);
    assertPositive('Provided resistance (Mf)', providedResistanceMf);
    Mf = providedResistanceMf;
  }

  if (isProvided(hvhz) && typeof hvhz !== 'boolean') {
    throw new Error('HVHZ status must be true, false, or omitted.');
  }
  const source = typeof resistanceSource === 'string' ? resistanceSource.trim() : '';

  const Kz = calculateKz(h, exposure);
  const qh = calculateVelocityPressure({
    Vult,
    Kz,
    Kzt: kztOverride,
    Ke: keOverride,
  });

  // Convert inches to feet.
  const L = tileLengthInches / 12;
  const b = tileWidthInches / 12;

  // Moment arm from the head of the tile to the point of uplift (direct deck, nail or screw).
  const La = MOMENT_ARM_FACTOR * L;

  // Equation 16-18. GCp is negative for uplift, so the bracket is greater than 1.
  const gcpTerm = 1.0 - GCp;
  const Ma = qh * Kd * liftCoefficientCL * b * L * La * gcpTerm;

  const reviewFlags = [];
  const flag = (code, level, message) => reviewFlags.push({ code, level, message });

  if (hvhz === true) {
    flag(
      'HVHZ_RAS127_GOVERNS',
      NOT_APPLICABLE,
      'Project is in the HVHZ (Miami-Dade or Broward). FBC-B Section 1609.6.3 does not apply there ' +
        '(1601.1 and 1501.1 exceptions). Tile attachment is checked with RAS 127, ' +
        'Mr = (Pasd x lambda) - Mg <= Mf, using the product approval values. This result is not that check.'
    );
    if (exposure === 'B') {
      flag(
        'EXPOSURE_B_IN_HVHZ',
        NOT_APPLICABLE,
        'Exposure B is not permitted in the HVHZ (FBC-B 1620.3: Exposure C unless Exposure D applies).'
      );
    }
  } else if (hvhz !== false) {
    flag(
      'JURISDICTION_UNSPECIFIED',
      REVIEW,
      'HVHZ status was not given. Confirm the project is outside Miami-Dade and Broward counties ' +
        'before relying on Section 1609.6.3.'
    );
  }

  const outsideLimits =
    tileLengthInches < TILE_LIMITS_IN.lengthMin ||
    tileLengthInches > TILE_LIMITS_IN.lengthMax ||
    tileWidthInches < TILE_LIMITS_IN.exposedWidthMin ||
    tileWidthInches > TILE_LIMITS_IN.exposedWidthMax;
  if (outsideLimits) {
    flag(
      'TILE_OUTSIDE_1609_6_3_LIMITS',
      NOT_APPLICABLE,
      `Tile length ${fmt(tileLengthInches)} in or exposed width ${fmt(tileWidthInches)} in is outside the ` +
        'Section 1609.6.3 limits (length 1.0 to 1.75 ft, exposed width 0.67 to 1.25 ft). ' +
        'Equation 16-18 does not apply; FBC-B 1504.2.1.2 calls for wind tunnel testing.'
    );
  }

  if (gcpSource === 'user') {
    flag(
      'GCP_USER_SPECIFIED',
      REVIEW,
      `GCp = ${fmt(GCp)} is user-specified (built-in zone ${zone} value ${fmt(defaultGCp)}). Record the ` +
        'ASCE 7-22 Chapter 30 figure, roof shape and slope, zone and effective wind area it comes from.'
    );
  } else if (!GCP_DEFAULTS_PE_VERIFIED) {
    flag(
      'GCP_DEFAULT_UNVERIFIED',
      REVIEW,
      `GCp = ${fmt(GCp)} is the built-in value for roof zone ${zone}. The built-in table takes no roof shape ` +
        'or slope and is not verified against ASCE 7-22 Chapter 30. Determine GCp for this roof and enter it.'
    );
  }

  if (kdSource === 'user') {
    flag(
      'KD_USER_SPECIFIED',
      REVIEW,
      `Kd = ${fmt(Kd)} is user-specified. 0.85 applies to building components and cladding (ASCE 7-22 Chapter 26).`
    );
  }

  if (liftCoefficientCL !== CL_CODE_VALUE) {
    flag(
      'CL_NOT_CODE_VALUE',
      REVIEW,
      `CL = ${fmt(liftCoefficientCL)} is not the code value ${CL_CODE_VALUE}. Another value must come from ` +
        'testing (FBC-B 1609.6.3 and 1504.2.1.3). Record the product approval or test report.'
    );
  }

  if (h > 60) {
    flag(
      'HEIGHT_OVER_60FT',
      REVIEW,
      `Mean roof height ${fmt(h)} ft exceeds 60 ft. The three roof zones and the built-in GCp table assume ` +
        'a building with h of 60 ft or less (ASCE 7-22 Chapter 30).'
    );
  }

  if (keOverride < 1) {
    flag(
      'KE_BELOW_1',
      REVIEW,
      `Ke = ${fmt(keOverride)} reduces qh. Record the site ground elevation (ASCE 7-22 Section 26.9).`
    );
  }

  if (Mf !== null && source === '') {
    flag(
      'MF_SOURCE_NOT_RECORDED',
      REVIEW,
      'The source of Mf is not recorded. Enter the product approval or NOA number and the attachment ' +
        'method, and confirm Mf is the allowable attachment resistance for that method.'
    );
  }

  return {
    Ma,
    qh,
    Kz,
    GCp,
    gcpTerm,
    gcpSource,
    defaultGCp,
    Kd,
    kdSource,
    CL: liftCoefficientCL,
    b,
    L,
    La,
    Mf,
    resistanceSource: source === '' ? null : source,
    result: decideResult(Ma, Mf, reviewFlags),
    reviewFlags,
    inputs: {
      Vult,
      h,
      exposure,
      roofZone: zone,
      tileLengthInches,
      tileWidthInches,
      Kzt: kztOverride,
      Ke: keOverride,
      hvhz: isProvided(hvhz) ? hvhz : null,
    },
    basis: CODE_BASIS,
  };
}

export default calculateTileUpliftMoment;

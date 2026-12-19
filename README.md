# Rigid Tile Uplift Calculator

Calculates the aerodynamic uplift moment on a concrete or clay roof tile under

**Florida Building Code, Building, 8th Edition (2023), Section 1609.6.3, Equation 16-18**

```
Ma = qh x Kd x CL x b x L x La x [1.0 - GCp]        (ft-lbf)
qh = 0.00256 x Kz x Kzt x Ke x V^2                  (psf, ASCE 7-22 Section 26.10.2)
```

V is the ultimate design wind speed, so `Ma` is a strength-level moment. `GCp` is the roof zone
coefficient of ASCE 7-22 Chapter 30 (negative for uplift), not adjusted for internal pressure.
The 9th Edition (2026), effective December 31, 2026, keeps the same section and equation number.

## Scope

- **Not a High-Velocity Hurricane Zone check.** Section 1609.6.3 does not apply in Miami-Dade and
  Broward counties (FBC 1601.1 and 1501.1 exceptions). Tile attachment there is checked with RAS 127,
  `Mr = (Pasd x lambda) - Mg <= Mf`, using the lambda, Mg and Mf of the product approval. This tool
  does not perform that check. For an HVHZ project it reports the moment and "Review required".
- Tile length 1.0 to 1.75 ft and exposed width 0.67 to 1.25 ft (Section 1609.6.3). Outside these
  limits Equation 16-18 does not apply and the tool gives no Pass or Fail. The other limitations of
  Section 1609.6.3 (single-lap interlocking tile, head lap, tail thickness, sheathing, underlayment,
  mortar or adhesive contact area) are not inputs and stay with the user.
- `La = 0.76 L`: nail- or screw-fastened tile laid direct to deck, axis of rotation at the head of
  the tile. Not valid for tile fastened only along the side or only by a tail clip.
- Tornado loads (Section 1609.6.3.1) are not covered.

## Result

`Mf` is compared with the strength-level `Ma`: no 0.6 ASD factor and no gravity restoring moment (Mg).

| Result | Meaning |
|---|---|
| none | No resistance entered. The moment is reported without a decision. |
| Fail | `Mf < Ma`. |
| Review required | Equation 16-18 does not apply (HVHZ, tile size), or `Mf >= Ma` but an input listed below needs engineering review. This is not a pass. |
| Pass | `Mf >= Ma` and no review flag. |

Inputs that put a result in review:

| Flag | Input |
|---|---|
| `HVHZ_RAS127_GOVERNS`, `EXPOSURE_B_IN_HVHZ` | Project in the HVHZ |
| `JURISDICTION_UNSPECIFIED` | HVHZ status not given |
| `TILE_OUTSIDE_1609_6_3_LIMITS` | Tile length or exposed width outside the limits |
| `GCP_DEFAULT_UNVERIFIED` | GCp taken from the built-in zone table |
| `GCP_USER_SPECIFIED` | GCp entered by the user |
| `KD_USER_SPECIFIED` | Kd other than 0.85 |
| `CL_NOT_CODE_VALUE` | CL other than 0.2 |
| `HEIGHT_OVER_60FT` | Mean roof height above 60 ft |
| `KE_BELOW_1` | Ground elevation factor below 1.0 |
| `MF_SOURCE_NOT_RECORDED` | Mf entered without its product approval and attachment method |

Invalid values are rejected with an error: CL of 0 or less, GCp of 0 or more, Kd outside 0.85 to 1.0,
Mf of 0 or less, Kzt below 1.0, and any blank or non-numeric value in a field that is in use.

## Open engineering items (PE review)

1. **Built-in GCp table.** `DEFAULT_GCP_BY_ZONE` (-0.9 / -1.3 / -2.0) takes no roof shape or slope
   and is not verified against ASCE 7-22 Chapter 30. While `GCP_DEFAULTS_PE_VERIFIED` is `false`,
   no result that uses the table is reported as Pass.
2. **Exposure constants.** `Kz = 2.41 (z/zg)^(2/alpha)` with alpha / zg of 7.5 / 3280 ft (B),
   9.8 / 2460 ft (C) and 11.5 / 1935 ft (D). Confirm against ASCE 7-22 Tables 26.10-1 and 26.11-1.
3. **Kd range.** 0.85 to 1.0. Confirm against ASCE 7-22 Table 26.6-1.
4. **Resistance basis.** Confirm that the `Mf` taken from a product approval may be compared with the
   strength-level `Ma` used here.

## Files

- `lib/tile-uplift-calculator.js`: the calculation. No dependencies.
- `RigidTileCalculator.jsx`: React form. It expects the host application's `@/components/ui/*`
  components, `framer-motion`, `lucide-react`, `react-router-dom` and an `@` path alias. This
  repository is not a runnable application on its own.
- `tests/`: regression tests. `package.json` exists for the tests only.

## Tests

```
npm install
npm test
```

`npm run test:lib` needs no install. The UI tests mount the component in jsdom against plain-HTML
stand-ins for the host application's components (`tests/support/ui-stubs.jsx`).

## License

MIT — free for residential engineering use, please cite WindCalculations.com

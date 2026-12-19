
import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { calculateTileUpliftMoment, DEFAULT_GCP_BY_ZONE, KD_BUILDINGS } from '@/lib/tile-uplift-calculator';
import { AlertTriangle, Calculator, Wind, HelpCircle, RefreshCw, CheckCircle, XCircle, FileText, Settings2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Switch } from "@/components/ui/switch";

// Single source for the zone coefficients: the library table.
const defaultGcpFor = (roofZone) =>
  Object.prototype.hasOwnProperty.call(DEFAULT_GCP_BY_ZONE, roofZone) ? String(DEFAULT_GCP_BY_ZONE[roofZone]) : '';

// Whole-string decimal parse. Blank, partial ("0.2abc") and non-decimal text give NaN, which the
// library rejects by name. parseFloat is not used because it accepts a leading numeric fragment.
const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const asText = (text) => (text === null || text === undefined ? '' : String(text).trim());
const toNumber = (text) => (DECIMAL.test(asText(text)) ? Number(asText(text)) : NaN);
const isBlank = (text) => asText(text) === '';

const DECISION = {
  Pass: { label: 'Pass', className: 'bg-green-600' },
  Fail: { label: 'Fail', className: 'bg-red-600' },
  Review: { label: 'Review required (not a pass)', className: 'bg-yellow-600' },
};

const RigidTileCalculator = () => {
  const initialInputs = {
    windSpeed: '175',
    meanHeight: '30',
    exposure: 'C',
    roofZone: '3',
    jurisdiction: 'hvhz',
    tileLength: '17',
    tileWidth: '12',
    liftCoefficient: '0.2',
    // Product data is never pre-filled: Mf and its source come from the product approval.
    providedResistance: '',
    resistanceSource: '',
    gcp: defaultGcpFor('3'),
    kd: String(KD_BUILDINGS),
  };

  const [inputs, setInputs] = useState(initialInputs);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  // A result or error belongs to the inputs it was computed from. Any edit removes it.
  const clearOutput = () => {
    setResults(null);
    setError('');
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setInputs(prev => ({ ...prev, [name]: value }));
    clearOutput();
  };

  const handleSelectChange = (name, value) => {
    // A GCp value never carries from one roof zone to another, in advanced mode or not.
    setInputs(prev => (
      name === 'roofZone'
        ? { ...prev, roofZone: value, gcp: defaultGcpFor(value) }
        : { ...prev, [name]: value }
    ));
    clearOutput();
  };

  const handleAdvancedChange = (checked) => {
    setShowAdvanced(checked);
    if (!checked) {
      setInputs(prev => ({ ...prev, gcp: defaultGcpFor(prev.roofZone), kd: String(KD_BUILDINGS) }));
    }
    clearOutput();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    setResults(null);

    const params = {
      Vult: toNumber(inputs.windSpeed),
      h: toNumber(inputs.meanHeight),
      exposure: inputs.exposure,
      roofZone: toNumber(inputs.roofZone),
      tileLengthInches: toNumber(inputs.tileLength),
      tileWidthInches: toNumber(inputs.tileWidth),
      liftCoefficientCL: toNumber(inputs.liftCoefficient),
      providedResistanceMf: isBlank(inputs.providedResistance) ? null : toNumber(inputs.providedResistance),
      resistanceSource: inputs.resistanceSource,
      // In advanced mode a blank or invalid override is an error, not a silent default.
      gcpOverride: showAdvanced ? toNumber(inputs.gcp) : null,
      kdOverride: showAdvanced ? toNumber(inputs.kd) : null,
      hvhz: inputs.jurisdiction === 'hvhz' ? true : inputs.jurisdiction === 'non-hvhz' ? false : null,
    };

    try {
      const calculatedResults = calculateTileUpliftMoment(params);
      setResults(calculatedResults);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleReset = () => {
    setInputs(initialInputs);
    setResults(null);
    setError('');
    setShowAdvanced(false);
  };

  const renderResultRow = (label, value, unit, tooltip) => (
    <div className="flex justify-between items-center py-3 px-4 even:bg-gray-50">
      <div className="flex items-center">
        <span className="font-medium text-gray-700">{label}</span>
        {tooltip && (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <HelpCircle className="w-4 h-4 ml-2 text-gray-400 cursor-pointer" />
              </TooltipTrigger>
              <TooltipContent>
                <p>{tooltip}</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>
      <span className="font-bold text-lg text-blue-600">{value} <span className="text-sm font-normal text-gray-500">{unit}</span></span>
    </div>
  );

  const decision = results && results.result ? DECISION[results.result] : null;

  return (
    <div className="grid lg:grid-cols-5 gap-8">
      <Card className="lg:col-span-2 h-fit">
        <CardHeader>
          <CardTitle className="flex items-center"><Calculator className="mr-2" /> Input Parameters</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div data-field="jurisdiction">
              <Label htmlFor="tile-jurisdiction">Project Location</Label>
              <Select onValueChange={(value) => handleSelectChange('jurisdiction', value)} value={inputs.jurisdiction}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="hvhz">HVHZ (Miami-Dade or Broward County)</SelectItem>
                  <SelectItem value="non-hvhz">Florida, outside the HVHZ</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <TooltipProvider>
              <div>
                <Label htmlFor="tile-windSpeed">Wind Speed, Vult (mph)</Label>
                <Input id="tile-windSpeed" name="windSpeed" value={inputs.windSpeed} onChange={handleInputChange} type="number" step="any" />
              </div>
              <div>
                <Label htmlFor="tile-meanHeight">Mean Roof Height, h (ft)</Label>
                <Input id="tile-meanHeight" name="meanHeight" value={inputs.meanHeight} onChange={handleInputChange} type="number" step="any" />
              </div>
            </TooltipProvider>

            <div className="grid sm:grid-cols-2 gap-4">
              <div data-field="exposure">
                <Label htmlFor="tile-exposure">Exposure Category</Label>
                <Select onValueChange={(value) => handleSelectChange('exposure', value)} value={inputs.exposure}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="B">B</SelectItem>
                    <SelectItem value="C">C</SelectItem>
                    <SelectItem value="D">D</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div data-field="roofZone">
                <Label htmlFor="tile-roofZone">Roof Zone</Label>
                <Select onValueChange={(value) => handleSelectChange('roofZone', value)} value={inputs.roofZone}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 (Interior)</SelectItem>
                    <SelectItem value="2">2 (Edge)</SelectItem>
                    <SelectItem value="3">3 (Corner)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="tile-tileLength">Tile Length, L (inches)</Label>
                <Input id="tile-tileLength" name="tileLength" value={inputs.tileLength} onChange={handleInputChange} type="number" step="any" />
              </div>
              <div>
                <Label htmlFor="tile-tileWidth">Exposed Tile Width, b (inches)</Label>
                <Input id="tile-tileWidth" name="tileWidth" value={inputs.tileWidth} onChange={handleInputChange} type="number" step="any" />
              </div>
            </div>

            <div>
              <Label htmlFor="tile-liftCoefficient">Lift Coefficient (CL)</Label>
              <Input id="tile-liftCoefficient" name="liftCoefficient" value={inputs.liftCoefficient} onChange={handleInputChange} type="number" step="any" />
            </div>

            <div>
              <Label htmlFor="tile-providedResistance">Attachment Resistance from Product Approval, Mf (ft-lbf)</Label>
              <Input id="tile-providedResistance" name="providedResistance" value={inputs.providedResistance} onChange={handleInputChange} type="number" step="any" placeholder="from the product approval / NOA" />
            </div>

            <div>
              <Label htmlFor="tile-resistanceSource">Source of Mf (approval no. and attachment method)</Label>
              <Input id="tile-resistanceSource" name="resistanceSource" value={inputs.resistanceSource} onChange={handleInputChange} type="text" placeholder="e.g., approval number, direct deck, 2 screws" />
            </div>

            <div className="flex items-center space-x-2 pt-4">
              <Switch id="advanced-options" checked={showAdvanced} onCheckedChange={handleAdvancedChange} />
              <Label htmlFor="advanced-options" className="flex items-center cursor-pointer"><Settings2 className="mr-2 h-4 w-4" /> Advanced Options</Label>
            </div>

            <AnimatePresence>
              {showAdvanced && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-4 overflow-hidden"
                >
                  <div className="grid sm:grid-cols-2 gap-4 pt-2">
                    <div>
                      <Label htmlFor="tile-gcp">GCp for this roof zone (negative)</Label>
                      <Input id="tile-gcp" name="gcp" value={inputs.gcp} onChange={handleInputChange} type="number" step="any" />
                    </div>
                    <div>
                      <Label htmlFor="tile-kd">Kd (0.85 to 1.0)</Label>
                      <Input id="tile-kd" name="kd" value={inputs.kd} onChange={handleInputChange} type="number" step="any" />
                    </div>
                  </div>
                  <p className="text-sm text-gray-500">GCp returns to the built-in value whenever the roof zone changes.</p>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex space-x-4 pt-4">
              <Button type="submit" className="w-full premium-button text-white">
                <Wind className="mr-2 h-4 w-4" /> Calculate
              </Button>
              <Button type="button" variant="outline" onClick={handleReset} className="w-full">
                <RefreshCw className="mr-2 h-4 w-4" /> Reset
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="lg:col-span-3">
        <AnimatePresence>
          {error && (
            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              <Alert variant="destructive" className="mb-6">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Error</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            </motion.div>
          )}
          {results && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
              <Card>
                <CardHeader>
                  <CardTitle>Calculation Results</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  {decision && (
                    <div data-testid="tile-decision" data-result={results.result} className={`p-4 text-center text-2xl font-bold text-white ${decision.className}`}>
                      <div className="flex items-center justify-center">
                        {results.result === 'Pass' && <CheckCircle className="mr-2" />}
                        {results.result === 'Fail' && <XCircle className="mr-2" />}
                        {results.result === 'Review' && <AlertTriangle className="mr-2" />}
                        {decision.label}
                      </div>
                    </div>
                  )}
                  {results.reviewFlags.length > 0 && (
                    <div data-testid="tile-review-flags" className="p-4 border-b bg-yellow-50 text-sm text-gray-800">
                      <p className="font-bold mb-2">Engineering review needed before this result is relied on:</p>
                      <ul className="list-disc pl-5 space-y-1">
                        {results.reviewFlags.map((flag) => (
                          <li key={flag.code} data-flag={flag.code}>{flag.message}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="p-4 border-b">
                    <div className="text-center">
                      <p className="text-lg text-gray-600">Aerodynamic Uplift Moment (Ma), strength level</p>
                      <p data-testid="tile-ma" className="text-5xl font-bold text-blue-600 my-2">{results.Ma.toFixed(2)} <span className="text-2xl font-medium text-gray-500">ft-lbf</span></p>
                      <p data-testid="tile-inputs-used" className="text-sm text-gray-500">
                        Inputs used: V = {results.inputs.Vult} mph, h = {results.inputs.h} ft, Exposure {results.inputs.exposure}, Roof zone {results.inputs.roofZone}, tile {results.inputs.tileLengthInches} x {results.inputs.tileWidthInches} in, {results.inputs.hvhz === true ? 'HVHZ' : results.inputs.hvhz === false ? 'outside the HVHZ' : 'location not given'}
                      </p>
                    </div>
                  </div>
                  <div className="border-b">
                    <h4 className="font-bold text-lg p-4 bg-gray-100">Calculation Breakdown</h4>
                    {renderResultRow("Velocity Pressure, qh", results.qh.toFixed(2), "psf", "Velocity pressure at mean roof height, ASCE 7-22 Section 26.10.2. Kd is not included in qh.")}
                    {renderResultRow("Exposure Coefficient, Kz", results.Kz.toFixed(2), "", "Based on height and exposure, per ASCE 7-22 Table 26.10-1.")}
                    {renderResultRow("Roof Pressure Coeff., GCp", results.GCp.toFixed(2), "", results.gcpSource === 'user' ? "User-specified roof zone coefficient." : "Built-in roof zone value. Not verified against ASCE 7-22 Chapter 30 for the roof shape and slope.")}
                    {renderResultRow("Coefficient Term, [1.0 - GCp]", results.gcpTerm.toFixed(2), "", "Bracket term of FBC Equation 16-18. GCp is not adjusted for internal pressure.")}
                    {renderResultRow("Directionality Factor, Kd", results.Kd.toFixed(2), "", "Wind directionality factor, 0.85 for building components and cladding per ASCE 7-22.")}
                    {renderResultRow("Lift Coefficient, CL", results.CL.toFixed(2), "", "0.2 for concrete and clay tile, or by test, per FBC 1609.6.3.")}
                    {renderResultRow("Exposed Tile Width, b", results.b.toFixed(2), "ft", "Exposed width of the roof tile.")}
                    {renderResultRow("Tile Length, L", results.L.toFixed(2), "ft", "Length of the roof tile.")}
                    {renderResultRow("Moment Arm, La", results.La.toFixed(2), "ft", "0.76 L from the head of the tile: nail- or screw-fastened tile laid direct to deck.")}
                    {results.Mf !== null && renderResultRow("Provided Resistance, Mf", results.Mf.toFixed(2), "ft-lbf", "User input from the product approval / NOA.")}
                  </div>
                  {results.Mf !== null && (
                    <p data-testid="tile-basis" className="p-4 text-sm text-gray-600">
                      Compared as {results.basis.comparison}
                    </p>
                  )}
                </CardContent>
                <CardFooter className="p-4 mt-4 flex-col space-y-4">
                  <Button asChild variant="outline" className="w-full">
                    <Link to="/wind-packages/custom-wind-load-certification">
                      <FileText className="mr-2 h-4 w-4" /> Need a Stamped Letter? Order Full Certification
                    </Link>
                  </Button>
                  <Alert variant="default">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Disclaimer</AlertTitle>
                    <AlertDescription>
                      This tool provides estimates based on Florida Building Code, Building, 8th Edition (2023), Section 1609.6.3, Equation 16-18 (rigid tile), and is not a substitute for professional engineering advice. Section 1609.6.3 does not apply in the High-Velocity Hurricane Zone, where tile attachment is checked with RAS 127 and the product approval values. Verify all designs with a licensed engineer.
                    </AlertDescription>
                  </Alert>
                </CardFooter>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default RigidTileCalculator;

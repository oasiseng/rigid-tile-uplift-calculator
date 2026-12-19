// Builds RigidTileCalculator.jsx against tests/support/ui-stubs.jsx and mounts it in jsdom, so the
// component's own state and handlers can be driven from Node. Used by the UI regression tests only.
//
// Files under test (override to run the same tests against another revision):
//   RTUC_COMPONENT  path to RigidTileCalculator.jsx        (default: repository root)
//   RTUC_LIB        path to lib/tile-uplift-calculator.js  (default: repository root)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const supportDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(supportDir, '..', '..');
const stubs = path.join(supportDir, 'ui-stubs.jsx');

export const paths = {
  component: path.resolve(process.env.RTUC_COMPONENT || path.join(repoRoot, 'RigidTileCalculator.jsx')),
  lib: path.resolve(process.env.RTUC_LIB || path.join(repoRoot, 'lib', 'tile-uplift-calculator.js')),
};

let dom = null;
let runtime = null;

function installDom(JSDOM) {
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  const w = dom.window;
  const define = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  define('window', w);
  define('document', w.document);
  define('navigator', w.navigator);
  for (const key of ['HTMLElement', 'HTMLInputElement', 'HTMLSelectElement', 'Event', 'MouseEvent', 'Node']) define(key, w[key]);
  for (const key of ['requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle']) define(key, w[key].bind(w));
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
}

async function load() {
  if (runtime) return runtime;
  let build;
  let JSDOM;
  try {
    ({ build } = await import('esbuild'));
    ({ JSDOM } = await import('jsdom'));
  } catch (cause) {
    throw new Error('UI tests need the devDependencies (esbuild, jsdom, react, react-dom). Run "npm install" first.', { cause });
  }
  installDom(JSDOM);

  // The component, the library and the test doubles are bundled. React stays external and is
  // loaded by Node from this repository's node_modules, so the tests and the component share one
  // React instance (React's Node build also lets the test process exit when the tests are done).
  // The bundle is written under node_modules/.cache so that "react" resolves from there even when
  // RTUC_COMPONENT points at a file outside this repository.
  const outdir = path.join(repoRoot, 'node_modules', '.cache', 'rtuc-ui-test');
  fs.mkdirSync(outdir, { recursive: true });
  const outfile = path.join(outdir, `calculator-${process.pid}-${Date.now()}.mjs`);

  await build({
    entryPoints: [paths.component],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    jsx: 'automatic',
    logLevel: 'silent',
    external: ['react', 'react-dom', 'react/jsx-runtime'],
    plugins: [{
      name: 'rtuc-test-aliases',
      setup(b) {
        b.onResolve({ filter: /^@\/lib\/tile-uplift-calculator$/ }, () => ({ path: paths.lib }));
        b.onResolve({ filter: /^@\/components\/ui\// }, () => ({ path: stubs }));
        b.onResolve({ filter: /^(framer-motion|lucide-react|react-router-dom)$/ }, () => ({ path: stubs }));
      },
    }],
  });

  try {
    const { default: Component } = await import(pathToFileURL(outfile).href);
    const { default: React, act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    runtime = { React, act, createRoot, Component };
  } finally {
    fs.rmSync(outfile, { force: true });
  }
  return runtime;
}

export function closeDom() {
  if (dom) dom.window.close();
  dom = null;
}

/** Mounts a fresh calculator and returns helpers that act like a user. */
export async function mountCalculator() {
  const { React, act, createRoot, Component } = await load();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(React.createElement(Component)); });

  const q = (selector) => container.querySelector(selector);
  const qa = (selector) => Array.from(container.querySelectorAll(selector));
  const setNativeValue = (el, value) => {
    const proto = el instanceof window.HTMLSelectElement ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  };
  // Selects are found by their data-field wrapper. Revision 54f7e9a has no wrappers; there the
  // form order is exposure, roof zone.
  const selectEl = (field) => {
    const tagged = q(`form [data-field="${field}"] select`);
    if (tagged) return tagged;
    if (q('form [data-field] select')) return null;
    return qa('form select')[{ exposure: 0, roofZone: 1 }[field]] || null;
  };

  const ui = {
    container,
    hasInput: (name) => !!q(`form input[name="${name}"]`),
    hasSelect: (field) => !!selectEl(field),
    async type(name, value) {
      const el = q(`form input[name="${name}"]`);
      if (!el) throw new Error(`input "${name}" is not rendered`);
      await act(async () => { setNativeValue(el, value); el.dispatchEvent(new window.Event('input', { bubbles: true })); });
    },
    async select(field, value) {
      const el = selectEl(field);
      if (!el) throw new Error(`select "${field}" is not rendered`);
      await act(async () => { setNativeValue(el, value); el.dispatchEvent(new window.Event('change', { bubbles: true })); });
    },
    // Sets a field only where the revision under test has it (the project-location and Mf-source
    // inputs do not exist at 54f7e9a).
    async selectIfPresent(field, value) { if (ui.hasSelect(field)) await ui.select(field, value); },
    async typeIfPresent(name, value) { if (ui.hasInput(name)) await ui.type(name, value); },
    async toggleAdvanced() { await act(async () => { q('input[role="switch"]').click(); }); },
    async calculate() { await act(async () => { q('form button[type="submit"]').click(); }); },
    async reset() {
      const button = qa('form button').find((el) => el.getAttribute('type') === 'button' && /Reset/.test(el.textContent));
      await act(async () => { button.click(); });
    },
    /** What the form and the result card show right now. */
    state() {
      const inputs = {};
      for (const el of qa('form input[name]')) inputs[el.getAttribute('name')] = el.value;
      const card = qa('[data-stub="card"]').find((el) => /Calculation Results/.test(el.textContent)) || null;
      const errorEl = qa('[role="alert"]').find((el) => el.getAttribute('data-variant') === 'destructive') || null;
      const view = {
        inputs,
        exposure: selectEl('exposure') ? selectEl('exposure').value : null,
        roofZone: selectEl('roofZone') ? selectEl('roofZone').value : null,
        advanced: !!(q('input[role="switch"]') && q('input[role="switch"]').checked),
        error: errorEl ? errorEl.textContent.replace(/^Error/, '').trim() : null,
        hasCard: !!card,
        decision: null,
        Ma: null,
        rows: {},
        flags: [],
        cardText: card ? card.textContent : null,
      };
      if (!card) return view;
      const tagged = card.querySelector('[data-testid="tile-decision"]');
      if (tagged) {
        view.decision = tagged.getAttribute('data-result');
      } else {
        const banner = Array.from(card.querySelectorAll('div')).find((el) => /text-2xl/.test(el.className || '') && /text-white/.test(el.className || ''));
        view.decision = banner ? banner.textContent.trim() : null;
      }
      const big = Array.from(card.querySelectorAll('p')).find((el) => /text-5xl/.test(el.className || ''));
      view.Ma = big ? big.textContent.replace(/\s+/g, ' ').trim() : null;
      for (const row of Array.from(card.querySelectorAll('div')).filter((el) => /justify-between/.test(el.className || ''))) {
        const label = row.querySelector('span.font-medium');
        const value = row.querySelector('span.font-bold');
        if (label && value) view.rows[label.textContent.trim()] = value.textContent.replace(/\s+/g, ' ').trim();
      }
      view.flags = Array.from(card.querySelectorAll('[data-flag]')).map((el) => el.getAttribute('data-flag'));
      return view;
    },
    async unmount() { await act(async () => { root.unmount(); }); container.remove(); },
  };
  return ui;
}

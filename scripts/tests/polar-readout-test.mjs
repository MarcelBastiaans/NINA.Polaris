// POLAR tab readout: severity bands, DD° MM' SS" segments, arrows, zoom levels.
//
// The readout shows ALT / AZ / Total Deviation as degrees, arcminutes and whole
// arcseconds. Its colour, status mark, arrow and "Move ..." text all come from
// a handful of small functions in app.js, and the bullseye zooms between fixed
// rim levels. They are cut out of app.js by name and run against a stub `this`,
// the same trick host-settings-test.mjs and histo-math-test.mjs use.
//
// Also checks that every new UI string has an entry in the catalogs, and that
// every severity colour token exists for the day and the night theme.
//
//   node scripts/tests/polar-readout-test.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const WWW = path.join(here, '..', '..', 'src', 'NINA.Polaris', 'wwwroot');
const src = fs.readFileSync(path.join(WWW, 'js', 'app.js'), 'utf8').replace(/\r/g, '');

let fails = 0;
const ok = (m) => console.log('  ok   ' + m);
const bad = (m) => { console.log('  FAIL ' + m); fails++; };
const eq = (name, got, want) => {
    JSON.stringify(got) === JSON.stringify(want)
        ? ok(name)
        : bad(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

// A method is either a one-line `name(args) { ... },` or runs to the next
// `\n        },` at the object's indentation.
function lift(name) {
    const start = src.indexOf(`\n        ${name}(`);
    if (start < 0) throw new Error(`not found in app.js: ${name}`);
    const eol = src.indexOf('\n', start + 1);
    const first = src.slice(start + 1, eol);
    if (/\},\s*$/.test(first) && first.includes('{') && !first.trimEnd().endsWith('{')) return first;
    const end = src.indexOf('\n        },', start);
    return src.slice(start + 1, end + '\n        },'.length);
}
const levels = /_polarRimSteps: (\[[^\]]*\]),/.exec(src);
if (!levels) throw new Error('_polarRimSteps not found');

const names = ['polarLimits', 'polarFmtArc', 'polarThrSet', 'polarThrApply', 'polarThrPresets', 'polarRimLevels',
    'polarSeverity', 'polarSevClass', 'polarSegs', 'polarRimFor',
    'polarAltAdvice', 'polarAzAdvice', 'polarAzErrSec', 'polarAltArrowDeg', 'polarAzArrowDeg',
    'polarReadoutRows'];
const make = (lat, polar, thresholds) => {
    const o = eval('({' + names.map(lift).join('\n') + `\n_polarRimSteps: ${levels[1]}\n})`);
    o.settings = { latitude: lat };
    o.polarThresholds = thresholds || { good: 60, fair: 120, poor: 300 };
    o._t = (k, v) => k.replace(/\{(\w+)\}/g, (_, n) => v[n]);
    o.$nextTick = () => {}; o.drawPolarBullseye = () => {};
    o.polar = Object.assign({ azErrorArcsec: 0, altErrorArcsec: 0, totalErrorArcsec: 0, invertAz: false }, polar);
    return o;
};
const app = make(-35.4, {});

console.log('== severity bands (whole arcseconds as displayed) ==');
for (const [v, want] of [[0, 'ok'], [59.4, 'ok'], [59.5, 'caution'], [119.4, 'caution'], [119.5, 'warn'],
    [120, 'warn'], [299.4, 'warn'], [299.5, 'err'], [300, 'err'], [-45, 'ok'], [-90, 'caution'], [null, 'ok'], [NaN, 'ok']])
    eq(`${v} arcsec is ${want}`, app.polarSeverity(v), want);
eq('class name', app.polarSevClass('warn'), 'text-warn');

console.log('== DD° MM\' SS" segments ==');
const seg = (v) => app.polarSegs(v).map(g => g.txt + ':' + g.cls.replace('text-', '')).join(' ');
eq('7\'54" is red, degrees green', seg(474), "00°:ok 07':err 54\":err");
eq('90" has green degrees, yellow minutes and seconds', seg(90), "00°:ok 01':caution 30\":caution");
eq('zero is all green', seg(0), "00°:ok 00':ok 00\":ok");
eq('a zero after the first digit keeps the severity colour', seg(300), "00°:ok 05':err 00\":err");
eq('59.6" carries into the minute', app.polarSegs(59.6).map(g => g.txt).join(' '), "00° 01' 00\"");
eq('3599.6" carries into the degree', app.polarSegs(3599.6).map(g => g.txt).join(' '), "01° 00' 00\"");
const txt = (v) => app.polarSegs(v).map(g => g.txt).join(' ');
eq('under 2 degrees keeps the seconds', txt(7199), "01° 59' 59\"");
eq('2 degrees and over drops the seconds', txt(7200), "02° 00'");
eq('2 degrees and over rounds to the minute', txt(22000), "06° 07'");
eq('minute rounding carries into the degree', txt(35999), '10°');
eq('10 degrees and over shows whole degrees only', txt(36000), '10°');
eq('rounds to the nearest degree', txt(43909), '12°');
eq('9.9 degrees rounds to a minute, not a degree', txt(35700), "09° 55'");
eq('180 degrees', txt(648000), '180°');
eq('large segments are all red', app.polarSegs(648000).map(g => g.cls), ['text-err']);
eq('2 degrees: degrees red, minutes red', app.polarSegs(7200).map(g => g.cls), ['text-err', 'text-err']);
eq('sign is dropped', app.polarSegs(-474).map(g => g.txt).join(' '), "00° 07' 54\"");
eq('no data', app.polarSegs(null).map(g => g.txt).join(' '), "--° --' --\"");

console.log('== bullseye rim: zoom out at once, zoom in with hysteresis ==');
for (const [v, prev, want] of [[12, undefined, 60], [40, undefined, 60], [200, undefined, 300], [1000, undefined, 1800],
    [36000, undefined, 36000], [43200, undefined, 108000], [150000, undefined, 216000], [216001, undefined, 324000], [500000, undefined, 648000], [648000, undefined, 648000], [1e9, undefined, 648000],
    [90000, 216000, 216000], [70000, 216000, 108000],
    [61, 60, 120], [50, 120, 120], [42.1, 120, 120], [41.9, 120, 60], [85, 300, 300], [83, 300, 120],
    [10, 300, 60], [211, 600, 600], [209, 600, 300]])
    eq(`error ${v}" with previous rim ${prev}" gives ${want}"`, app.polarRimFor(v, prev), want);

console.log('== arrows and "Move ..." text, both hemispheres ==');
for (const lat of [-35.4, 40]) {
    const south = lat < 0;
    for (const az of [200, -200]) {
        for (const alt of [150, -150]) {
            const a = make(lat, { azErrorArcsec: az, altErrorArcsec: alt, totalErrorArcsec: Math.hypot(az, alt) });
            const rows = Object.fromEntries(a.polarReadoutRows().map(r => [r.key, r]));
            const word = rows.az.instr.replace('Move ', '');
            // existing convention: north +az = move west, south +az = move east
            eq(`lat ${lat} az ${az}: move ${(az > 0) !== south ? 'West' : 'East'}`, word, (az > 0) !== south ? 'West' : 'East');
            // facing the pole: north west = left (270), south west = right (90)
            eq(`lat ${lat} az ${az}: arrow matches the word`, rows.az.rot, (word === 'West') !== south ? 270 : 90);
            eq(`lat ${lat} alt ${alt}: ${alt > 0 ? 'Down' : 'Up'}`, [rows.alt.instr, rows.alt.rot],
                alt > 0 ? ['Move Down', 180] : ['Move Up', 0]);
        }
    }
}
{
    const a = make(-35.4, { azErrorArcsec: 200, altErrorArcsec: 0, totalErrorArcsec: 200, invertAz: true });
    const r = a.polarReadoutRows().find(x => x.key === 'az');
    eq('invert-az flips the text and the number together', [r.instr, r.arcsec], ['Move West', -200]);
}
{
    const a = make(-35.4, { azErrorArcsec: 0, altErrorArcsec: 0, totalErrorArcsec: 0 });
    const rows = a.polarReadoutRows();
    eq('no error: no arrow, no text', rows.map(r => [r.rot, r.instr]), [[null, ''], [null, ''], [null, '']]);
    eq('total row never has an arrow', a.polarReadoutRows()[2].rot, null);
}

console.log('== status marks follow the same bands ==');
for (const [v, mark] of [[30, '✓'], [90, '▲'], [200, '▲▲'], [400, '✖']]) {
    const a = make(-35, { azErrorArcsec: v, altErrorArcsec: 0, totalErrorArcsec: v });
    eq(`${v}" is ${mark}`, a.polarReadoutRows()[2].mark, mark);
}

console.log('== configurable limits ==');
const T = (g, f, p) => ({ good: g, fair: f, poor: p });
const sevAt = (th, v) => make(-35, {}, th).polarSeverity(v);
eq('default limits', app.polarLimits(), T(60, 120, 300));
eq('precision 10/30/120: 9 green, 10 yellow', [sevAt(T(10, 30, 120), 9), sevAt(T(10, 30, 120), 10)], ['ok', 'caution']);
eq('precision 10/30/120: 29 yellow, 30 orange', [sevAt(T(10, 30, 120), 29), sevAt(T(10, 30, 120), 30)], ['caution', 'warn']);
eq('precision 10/30/120: 119 orange, 120 red', [sevAt(T(10, 30, 120), 119), sevAt(T(10, 30, 120), 120)], ['warn', 'err']);
eq('relaxed 120/300/900: 100" is still green', sevAt(T(120, 300, 900), 100), 'ok');
eq('relaxed segments take the new colour', make(-35, {}, T(120, 300, 900)).polarSegs(200).map(g => g.cls), ['text-ok', 'text-caution', 'text-caution']);
eq('relaxed: 100" has all-green segments', make(-35, {}, T(120, 300, 900)).polarSegs(100).map(g => g.cls), ['text-ok', 'text-ok', 'text-ok']);
for (const bad_ of [null, {}, T(0, 60, 300), T(60, 60, 300), T(30, 60, 60), T(50, 40, 300), T(30, 60, 3601), { good: 'x', fair: 60, poor: 300 }])
    eq(`invalid ${JSON.stringify(bad_)} falls back to the default`, make(-35, {}, bad_).polarLimits(), T(60, 120, 300));
eq('rim levels follow the limits', make(-35, {}, T(10, 30, 120)).polarRimLevels().slice(0, 5), [10, 30, 120, 600, 1800]);
eq('steps at or below the orange limit are dropped', make(-35, {}, T(120, 600, 3600)).polarRimLevels().slice(0, 5), [120, 600, 3600, 7200, 14400]);
eq('a rim of 3 limits plus the fixed steps, ascending', (() => { const l = make(-35, {}, T(25, 90, 1000)).polarRimLevels(); return l.every((v, i) => !i || v > l[i - 1]); })(), true);
eq('error under the green limit gets the smallest rim', make(-35, {}, T(10, 30, 120)).polarRimFor(8, undefined), 10);
eq('error between limits gets the next rim', make(-35, {}, T(10, 30, 120)).polarRimFor(50, undefined), 120);
eq('marks and tooltips use the limits', make(-35, { azErrorArcsec: 20, totalErrorArcsec: 20 }, T(10, 30, 120)).polarReadoutRows()[2].markTitle, '10″ to 30″');
eq('tooltip for the red band', make(-35, { azErrorArcsec: 500, totalErrorArcsec: 500 }, T(10, 30, 120)).polarReadoutRows()[2].markTitle, 'Over 2′');
eq('default tooltips', [30, 90, 200, 400].map(v => make(-35, { azErrorArcsec: v, totalErrorArcsec: v }).polarReadoutRows()[2].markTitle),
    ['Under 1′: on target', '1′ to 2′', '2′ to 5′', 'Over 5′']);
for (const [a, want] of [[45, '45″'], [60, '1′'], [90, '1′30″'], [300, '5′'], [3600, '1°'], [5400, '1.5°']])
    eq(`polarFmtArc(${a})`, app.polarFmtArc(a), want);
{
    const a = make(-35, {});
    const typed = (key, v) => { const el = { value: v }; a.polarThrSet(key, el); return [el.value, a.polarLimits()]; };
    eq('typing the green limit applies it', typed('good', '20')[1], T(20, 120, 300));
    eq('green cannot reach the yellow limit', typed('good', '999')[0], 119);
    eq('yellow cannot go to green or under', typed('fair', '5')[0], 120);
    eq('orange is capped at 1 degree', typed('poor', '99999')[0], 3600);
    eq('text is rejected, the old value is put back', typed('poor', 'abc')[0], 3600);
    eq('a decimal is rounded', typed('good', '12.6')[0], 13);
    a.polarThrApply(a.polarThrPresets().find(p => p.id === 'default').t);
    eq('default preset restores 60/120/300', a.polarLimits(), T(60, 120, 300));
}
eq('every preset is a valid limit set', app.polarThrPresets().map(p => make(-35, {}, p.t).polarLimits()), app.polarThrPresets().map(p => p.t));

console.log('== translations and colour tokens ==');
const KEYS = ['ALT', 'AZ', 'Total Deviation', 'Move Up', 'Move Down', 'Move East', 'Move West',
    'Under {v}: on target', '{a} to {b}', 'Over {v}', 'Scale: edge = {v}',
    'Polar Alignment', 'Green below', 'Yellow below', 'Orange below', 'Red at or above the orange limit',
    'arcsec', 'Relaxed', 'Presets',
    'Error limits for the polar alignment readout and the bullseye. The readout is green when the error is below the first limit, so that limit is the accuracy you need.',
    'Each limit must be above the one before it. The orange limit can be at most 1°.',
    'Saved on this host, so every browser sees the same limits.'];
const loc = (f) => JSON.parse(fs.readFileSync(path.join(WWW, 'data', 'locales', f), 'utf8'));
const source = loc('_source.json');
for (const k of KEYS) (k in source) ? ok(`_source has "${k}"`) : bad(`_source is missing "${k}"`);
for (const lang of ['de', 'es', 'fr', 'pt-BR', 'ru']) {
    const cat = loc(`${lang}.json`), mach = loc(`${lang}.machine.json`);
    const missing = KEYS.filter(k => !cat[k]);
    missing.length ? bad(`${lang}.json is missing ${missing.join(', ')}`) : ok(`${lang}.json has all ${KEYS.length} strings`);
    const unflagged = KEYS.filter(k => !(k in mach));
    unflagged.length ? bad(`${lang}.machine.json is missing ${unflagged.join(', ')}`) : ok(`${lang}.machine.json flags them`);
    const dashes = KEYS.filter(k => /[—–]/.test(cat[k] || ''));
    dashes.length ? bad(`${lang}: dash in ${dashes.join(', ')}`) : ok(`${lang}: no em or en dashes`);
    const lost = KEYS.filter(k => (k.match(/\{\w+\}/g) || []).some(ph => !(cat[k] || '').includes(ph)));
    lost.length ? bad(`${lang}: placeholder lost in ${lost.join(', ')}`) : ok(`${lang}: placeholders kept`);
    const stale = ['Under 30″: on target', '30″ to 1′', '1′ to 5′', 'Over 5′'].filter(k => k in cat);
    stale.length ? bad(`${lang}: old fixed-number keys still there: ${stale.join(', ')}`) : ok(`${lang}: old fixed-number keys removed`);
}
const base = fs.readFileSync(path.join(WWW, 'css', 'parts', '01-base-statusbar.css'), 'utf8');
const night = fs.readFileSync(path.join(WWW, 'css', 'night-mode.css'), 'utf8');
for (const t of ['ok', 'caution', 'warn', 'err', 'ink-rgb']) {
    base.includes(`--polar-${t}:`) ? ok(`day token --polar-${t}`) : bad(`--polar-${t} missing in the base theme`);
    night.includes(`--polar-${t}:`) ? ok(`night token --polar-${t}`) : bad(`--polar-${t} missing in night-mode.css`);
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);

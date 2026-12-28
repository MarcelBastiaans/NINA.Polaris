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
const levels = /_polarRimLevels: (\[[^\]]*\]),/.exec(src);
if (!levels) throw new Error('_polarRimLevels not found');

const names = ['polarSeverity', 'polarSevClass', 'polarSegs', 'polarRimFor',
    'polarAltAdvice', 'polarAzAdvice', 'polarAzErrSec', 'polarAltArrowDeg', 'polarAzArrowDeg',
    'polarReadoutRows'];
const make = (lat, polar) => {
    const o = eval('({' + names.map(lift).join('\n') + `\n_polarRimLevels: ${levels[1]}\n})`);
    o.settings = { latitude: lat };
    o.polar = Object.assign({ azErrorArcsec: 0, altErrorArcsec: 0, totalErrorArcsec: 0, invertAz: false }, polar);
    return o;
};
const app = make(-35.4, {});

console.log('== severity bands (whole arcseconds as displayed) ==');
for (const [v, want] of [[0, 'ok'], [29.4, 'ok'], [29.5, 'caution'], [59.4, 'caution'], [59.5, 'warn'],
    [60, 'warn'], [299.4, 'warn'], [299.5, 'err'], [300, 'err'], [-45, 'caution'], [null, 'ok'], [NaN, 'ok']])
    eq(`${v} arcsec is ${want}`, app.polarSeverity(v), want);
eq('class name', app.polarSevClass('warn'), 'text-warn');

console.log('== DD° MM\' SS" segments ==');
const seg = (v) => app.polarSegs(v).map(g => g.txt + ':' + g.cls.replace('text-', '')).join(' ');
eq('7\'54" is red, degrees green', seg(474), "00°:ok 07':err 54\":err");
eq('45" has green degrees and minutes', seg(45), "00°:ok 00':ok 45\":caution");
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
for (const [v, prev, want] of [[12, undefined, 30], [40, undefined, 60], [200, undefined, 300], [1000, undefined, 1800],
    [36000, undefined, 36000], [43200, undefined, 108000], [150000, undefined, 216000], [216001, undefined, 324000], [500000, undefined, 648000], [648000, undefined, 648000], [1e9, undefined, 648000],
    [90000, 216000, 216000], [70000, 216000, 108000],
    [31, 30, 60], [25, 60, 60], [21.1, 60, 60], [20.9, 60, 30], [43, 300, 300], [41, 300, 60],
    [10, 300, 30], [211, 600, 600], [209, 600, 300]])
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
for (const [v, mark] of [[10, '✓'], [40, '▲'], [100, '▲▲'], [400, '✖']]) {
    const a = make(-35, { azErrorArcsec: v, altErrorArcsec: 0, totalErrorArcsec: v });
    eq(`${v}" is ${mark}`, a.polarReadoutRows()[2].mark, mark);
}

console.log('== translations and colour tokens ==');
const KEYS = ['ALT', 'AZ', 'Total Deviation', 'Move Up', 'Move Down', 'Move East', 'Move West',
    'Under 30″: on target', '30″ to 1′', '1′ to 5′', 'Over 5′', 'Scale: edge = {v}'];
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
    const lost = KEYS.filter(k => k.includes('{v}') && !(cat[k] || '').includes('{v}'));
    lost.length ? bad(`${lang}: placeholder lost in ${lost.join(', ')}`) : ok(`${lang}: {v} placeholder kept`);
}
const base = fs.readFileSync(path.join(WWW, 'css', 'parts', '01-base-statusbar.css'), 'utf8');
const night = fs.readFileSync(path.join(WWW, 'css', 'night-mode.css'), 'utf8');
for (const t of ['ok', 'caution', 'warn', 'err', 'ink-rgb']) {
    base.includes(`--polar-${t}:`) ? ok(`day token --polar-${t}`) : bad(`--polar-${t} missing in the base theme`);
    night.includes(`--polar-${t}:`) ? ok(`night token --polar-${t}`) : bad(`--polar-${t} missing in night-mode.css`);
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);

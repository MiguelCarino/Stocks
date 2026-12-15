// node --test tests/   (no browser): every script this site runs is labelled for GNU LibreJS. External scripts
// have a row in jslicense.html (JavaScript License Web Labels, written by Carino-Systems/baseline/apply.py);
// each page that runs a script links to it with rel="jslicense"; inline scripts carry @license / @license-end;
// and no markup has an on*= handler, which LibreJS would block. A new script file means running apply.py.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
// Not served to a browser, or not part of the site.
const SKIP = /(^|\/)(node_modules|tests?|desktop|src-tauri|\.git|\.forgejo|\.github)(\/|$)|\.test\.m?js$|(^|\/)LICENSE[^/]*$/;
function walk(dir = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const f = dir ? dir + '/' + e.name : e.name;
    if (SKIP.test(f)) continue;
    if (e.isDirectory()) out.push(...walk(f));
    else out.push(f);
  }
  return out;
}
const FILES = walk();
const SCRIPTS = FILES.filter((f) => /\.m?js$/.test(f));
const PAGES = FILES.filter((f) => f.endsWith('.html') && !/(^|\/)vendor\//.test(f)
  && !['404.html', 'jslicense.html'].includes(path.basename(f)));
// The licence pages LibreJS knows (its common/license_definitions.json), for the ones Carino uses.
const LICENCES = {
  'http://www.gnu.org/licenses/agpl-3.0.html': 'AGPL-3.0',
  'http://www.gnu.org/licenses/gpl-3.0.html': 'GPL-3.0',
  'http://www.gnu.org/licenses/lgpl-3.0.html': 'LGPL-3.0',
  'http://www.jclark.com/xml/copying.txt': 'Expat',
  'http://www.apache.org/licenses/LICENSE-2.0': 'Apache-2.0',
  'http://www.mozilla.org/MPL/2.0': 'MPL-2.0',
  'http://opensource.org/licenses/BSD-3-Clause': 'BSD-3-Clause',
  'http://www.freebsd.org/copyright/freebsd-license.html': 'BSD-2-Clause',
  'https://www.isc.org/downloads/software-support-policy/isc-license/': 'ISC',
  'https://www.zlib.net/zlib_license.html': 'Zlib'
};
const SCRIPT = /<script(\s[^>]*)?>([\s\S]*?)<\/script\s*>/gi;
const NOT_JS = /\btype\s*=\s*["']?(?!(?:text|application)\/(?:java|ecma)script|module)[^"'\s>]+/i;

function labels() {
  const table = /<table id="jslicense-labels1">([\s\S]*?)<\/table>/.exec(read('jslicense.html'));
  assert.ok(table, 'jslicense.html has the jslicense-labels1 table');
  const rows = {};
  for (const tr of table[1].matchAll(/<tr><td>([\s\S]*?)<\/td><td>([\s\S]*?)<\/td><td>([\s\S]*?)<\/td><\/tr>/g)) {
    const href = (cell) => [...cell.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]);
    rows[href(tr[1])[0]] = { licences: href(tr[2]), source: href(tr[3])[0] };
  }
  return rows;
}

test('every script the site serves has a web label, with a licence LibreJS knows and a source', () => {
  const rows = labels();
  for (const f of SCRIPTS) assert.ok(rows[f], `${f} has no row in jslicense.html (run Carino-Systems/baseline/apply.py --write)`);
  for (const [f, r] of Object.entries(rows)) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), `jslicense.html names a missing file: ${f}`);
    assert.ok(r.licences.length && r.licences.every((l) => LICENCES[l]), `${f}: a licence LibreJS does not know`);
    if (/(^|\/)vendor\/|carino-html2canvas\.js$/.test(f)) assert.match(r.source, /^https:\/\//, `${f}: a library links to its upstream release`);
    else assert.strictEqual(r.source, f, `${f}: its source is the file itself`);
  }
});

test('each page that runs a script links to the labels, labels its inline scripts and has no on*= handler', () => {
  for (const p of PAGES) {
    const html = read(p);
    const inline = [...html.matchAll(SCRIPT)].filter((m) => !/\ssrc\s*=/.test(m[1] || '') && !NOT_JS.test(m[1] || '') && m[2].trim());
    if (!/<script\b(?![^>]*\btype\s*=\s*["']?application\/(?:ld\+)?json)/i.test(html)) continue;
    const up = '../'.repeat(p.split('/').length - 1);
    assert.match(html, new RegExp(`<(a|link)\\b[^>]*href="${up}jslicense\\.html"[^>]*rel="jslicense"|<(a|link)\\b[^>]*rel="jslicense"[^>]*href="${up}jslicense\\.html"`),
      `${p} links to ${up}jslicense.html with rel="jslicense"`);
    for (const m of inline) {
      assert.match(m[2], /^\s*\/\/ @license magnet:\?xt=urn:btih:[0-9a-f]{40}&dn=[\w.-]+ \S+/, `${p}: an inline script without @license`);
      assert.match(m[2], /\/\/ @license-end\s*$/, `${p}: an inline script without @license-end`);
    }
    const markup = html.replace(SCRIPT, '').replace(/<!--[\s\S]*?-->/g, '');
    const on = /<[a-zA-Z][^>]*?\s(on[a-z]+)\s*=/.exec(markup);
    assert.ok(!on, `${p}: an ${on && on[1]}= handler (LibreJS blocks it: use a data-* attribute and a listener)`);
  }
});

test('the labels page runs no script itself', () => {
  assert.ok(!/<script/i.test(read('jslicense.html')));
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

function walkJs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJs(full));
    else if (entry.isFile() && entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

test('manifest.json is valid MV3 and all referenced files exist', () => {
  const manifestPath = path.join(ROOT, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.background && manifest.background.service_worker);
  assert.ok(manifest.action && manifest.action.default_popup);
  assert.ok(Array.isArray(manifest.content_scripts) && manifest.content_scripts.length > 0);

  const refs = [
    manifest.background.service_worker,
    manifest.action.default_popup,
    ...Object.values(manifest.icons || {}),
    ...Object.values((manifest.action && manifest.action.default_icon) || {})
  ];
  for (const cs of manifest.content_scripts) {
    refs.push(...(cs.js || []), ...(cs.css || []));
  }
  for (const rel of refs) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing file referenced in manifest.json: ${rel}`);
  }
});

test('icon PNGs have valid PNG signatures and expected dimensions', () => {
  const expected = [16, 32, 48, 128];
  const magic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const size of expected) {
    const p = path.join(ROOT, 'assets', `icon-${size}.png`);
    const buf = fs.readFileSync(p);
    assert.ok(buf.subarray(0, 8).equals(magic), `Invalid PNG signature in ${p}`);
    assert.equal(buf.toString('ascii', 12, 16), 'IHDR');
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    assert.equal(width, size, `Expected width ${size} for ${p}, got ${width}`);
    assert.equal(height, size, `Expected height ${size} for ${p}, got ${height}`);
  }
});

test('all JS files in src/, demo/, and tests/ pass node --check syntax validation', () => {
  const dirs = ['src', 'demo', 'tests'].map((d) => path.join(ROOT, d));
  const files = dirs.flatMap((d) => walkJs(d));
  assert.ok(files.length >= 12);
  for (const file of files) {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  }
});

test('manifest declares the chat-mode shortcut and the scripting permission it needs', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.ok(manifest.permissions.includes('scripting'), 'scripting permission is needed to inject into already-open tabs');
  const cmd = manifest.commands && manifest.commands['chat-mode'];
  assert.ok(cmd && cmd.suggested_key && cmd.suggested_key.default, 'chat-mode command with a default key');
  const withKeys = Object.values(manifest.commands).filter((c) => c.suggested_key);
  assert.ok(withKeys.length <= 4, 'Chrome allows at most 4 commands with suggested keys');
});

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, it } from 'node:test';

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));

let dir;

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'buddy-bin-'));
});

after(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** Run the CLI through a link named like an installed bin, the way npm does. */
function usageAs(name) {
  const link = join(dir, name);
  symlinkSync(cli, link);
  // No command prints usage and exits 0.
  return execFileSync(process.execPath, [link], { encoding: 'utf8', env: { ...process.env, BUDDY_HOME: dir } });
}

describe('bins', () => {
  // The plugin starts the server with `npx -y github:DragonSecurity/buddy-mcp#semver:^2`
  // and names no command. With more than one bin, npx runs the one named like the
  // package, so the server has to stay behind `buddy-mcp` whatever else is added.
  it('keeps the server behind the bin named for the package', () => {
    assert.equal(manifest.bin[manifest.name], 'dist/index.js');
  });

  it('serves the CLI as both buddy and buddy-import', () => {
    assert.equal(manifest.bin.buddy, 'dist/cli.js');
    assert.equal(manifest.bin['buddy-import'], 'dist/cli.js');
  });

  it('prints usage under the name it was run as', () => {
    assert.match(usageAs('buddy'), /^ {2}buddy serve \[--port <n>\]$/m);
    assert.match(usageAs('buddy-import'), /^ {2}buddy-import serve \[--port <n>\]$/m);
  });
});

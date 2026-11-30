import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildAll, EXPECTED } from './fixtures/build.js';
import { runGit } from './fixtures/git.js';

const tmpBase = join(dirname(fileURLToPath(import.meta.url)), '.tmp');
let work;
let repos;

// Returns the non-empty lines of a git command's output.
function lines(dir, ...args) {
  const out = runGit(dir, args);
  return out === '' ? [] : out.split('\n');
}

// Returns the sorted list of ref names under a prefix.
function refNames(dir, prefix) {
  return lines(dir, 'for-each-ref', '--format=%(refname:strip=2)', prefix).sort();
}

before(() => {
  mkdirSync(tmpBase, { recursive: true });
  work = mkdtempSync(join(tmpBase, 'fixtures-test-'));
  repos = buildAll(join(work, 'a'));
});

after(() => {
  rmSync(work, { recursive: true, force: true });
});

for (const [name, expected] of Object.entries(EXPECTED)) {
  test(`fixture ${name}`, () => {
    const dir = repos[name];
    assert.equal(Number(runGit(dir, ['rev-list', '--all', '--count'])), expected.commits, 'commits');
    assert.equal(Number(runGit(dir, ['rev-list', '--all', '--merges', '--count'])), expected.merges, 'merges');
    assert.equal(lines(dir, 'rev-list', '--all', '--max-parents=0').length, expected.roots, 'roots');
    const maxParents = Math.max(...lines(dir, 'rev-list', '--all', '--parents').map((l) => l.split(' ').length - 1));
    assert.equal(maxParents, expected.maxParents, 'max parents');
    assert.deepEqual(refNames(dir, 'refs/heads'), [...expected.branches].sort(), 'branches');
    assert.deepEqual(refNames(dir, 'refs/tags'), [...expected.tags].sort(), 'tags');
    const head = spawnSync('git', ['symbolic-ref', '-q', 'HEAD'], { cwd: dir });
    assert.equal(head.status !== 0, expected.detached, 'detached');
  });
}

test('building twice gives identical commit hashes', () => {
  const second = buildAll(join(work, 'b'));
  for (const name of Object.keys(EXPECTED)) {
    const hashes = (dir) => lines(dir, 'rev-list', '--all', '--date-order');
    assert.deepEqual(hashes(second[name]), hashes(repos[name]), name);
  }
});

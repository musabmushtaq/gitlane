import { mkdirSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRepo, runGit } from './git.js';

// Builds a straight line of four commits on main.
export function buildLinear(dir) {
  const r = createRepo(dir);
  for (const n of ['one', 'two', 'three', 'four']) r.commit(`linear: ${n}`);
  return dir;
}

// Builds a feature branch that forks from main and is merged back with a merge commit.
export function buildBranchMerge(dir) {
  const r = createRepo(dir);
  r.commit('base: first');
  r.commit('base: second');
  r.git('checkout', '-q', '-b', 'feature');
  r.commit('feature: start');
  r.commit('feature: finish');
  r.git('checkout', '-q', 'main');
  r.commit('main: continue');
  r.merge('merge feature into main', 'feature');
  return dir;
}

// Builds main and develop, both active over many rows, with develop syncing from main once.
export function buildLongLivedBranches(dir) {
  const r = createRepo(dir);
  r.commit('init');
  r.git('checkout', '-q', '-b', 'develop');
  for (let i = 1; i <= 4; i += 1) {
    r.git('checkout', '-q', 'main');
    r.commit(`main: change ${i}`);
    r.git('checkout', '-q', 'develop');
    r.commit(`develop: change ${i}`);
    if (i === 2) r.merge('sync main into develop', 'main');
  }
  r.git('checkout', '-q', 'main');
  return dir;
}

// Builds an octopus merge of three topic branches into main (four parents).
export function buildOctopus(dir) {
  const r = createRepo(dir);
  r.commit('base');
  for (const name of ['topic-a', 'topic-b', 'topic-c']) {
    r.git('checkout', '-q', '-b', name, 'main');
    r.commit(`${name}: work`);
  }
  r.git('checkout', '-q', 'main');
  r.commit('main: work');
  r.merge('octopus merge of three topics', 'topic-a', 'topic-b', 'topic-c');
  return dir;
}

// Builds two branches that each merge the other's tip, so the merge lines cross.
export function buildCrissCross(dir) {
  const r = createRepo(dir);
  r.commit('base');
  r.git('checkout', '-q', '-b', 'side');
  const sideTip = r.commit('side: work');
  r.git('checkout', '-q', 'main');
  const mainTip = r.commit('main: work');
  r.git('checkout', '-q', 'side');
  r.merge('side takes main', mainTip);
  r.git('checkout', '-q', 'main');
  r.merge('main takes side', sideTip);
  r.merge('main takes side again', 'side');
  return dir;
}

// Builds three unrelated root commits, two of them joined by a merge.
export function buildMultipleRoots(dir) {
  const r = createRepo(dir);
  r.commit('main: root');
  r.commit('main: second');
  r.git('checkout', '-q', '--orphan', 'other');
  r.commit('other: root');
  r.commit('other: second');
  r.git('checkout', '-q', '--orphan', 'third');
  r.commit('third: root');
  r.git('checkout', '-q', 'main');
  r.merge('join other into main', 'other');
  return dir;
}

// Builds a linear history and then checks out an older commit by hash.
export function buildDetachedHead(dir) {
  const r = createRepo(dir);
  const hashes = ['one', 'two', 'three', 'four'].map((n) => r.commit(`detached: ${n}`));
  r.git('checkout', '-q', hashes[1]);
  return dir;
}

// Builds one commit that carries four branches and four tags.
export function buildManyRefs(dir) {
  const r = createRepo(dir);
  r.commit('first');
  r.commit('second');
  const tip = r.commit('tagged tip');
  for (const b of ['feature-a', 'feature-b', 'release']) r.git('branch', b, tip);
  for (const t of ['v0.1.0', 'v0.2.0', 'v0.2.1-rc1', 'nightly']) r.git('tag', t, tip);
  return dir;
}

// Builds a six commit source repo next to dir and shallow clones it to depth 2.
export function buildShallow(dir) {
  const source = join(dirname(resolve(dir)), `${basename(dir)}.origin`);
  const r = createRepo(source);
  for (let i = 1; i <= 6; i += 1) r.commit(`source: commit ${i}`);
  mkdirSync(dirname(resolve(dir)), { recursive: true });
  runGit(dirname(resolve(dir)), ['clone', '-q', '--depth', '2', pathToFileURL(source).href, resolve(dir)]);
  return dir;
}

const BUILDERS = {
  'linear': buildLinear,
  'branch-merge': buildBranchMerge,
  'long-lived-branches': buildLongLivedBranches,
  'octopus': buildOctopus,
  'criss-cross': buildCrissCross,
  'multiple-roots': buildMultipleRoots,
  'detached-head': buildDetachedHead,
  'many-refs': buildManyRefs,
  'shallow': buildShallow,
};

// Expected shape of each fixture, for tests to assert against.
export const EXPECTED = {
  'linear': { commits: 4, merges: 0, roots: 1, maxParents: 1, branches: ['main'], tags: [], detached: false },
  'branch-merge': { commits: 6, merges: 1, roots: 1, maxParents: 2, branches: ['feature', 'main'], tags: [], detached: false },
  'long-lived-branches': { commits: 10, merges: 1, roots: 1, maxParents: 2, branches: ['develop', 'main'], tags: [], detached: false },
  'octopus': { commits: 6, merges: 1, roots: 1, maxParents: 4, branches: ['main', 'topic-a', 'topic-b', 'topic-c'], tags: [], detached: false },
  'criss-cross': { commits: 6, merges: 3, roots: 1, maxParents: 2, branches: ['main', 'side'], tags: [], detached: false },
  'multiple-roots': { commits: 6, merges: 1, roots: 3, maxParents: 2, branches: ['main', 'other', 'third'], tags: [], detached: false },
  'detached-head': { commits: 4, merges: 0, roots: 1, maxParents: 1, branches: ['main'], tags: [], detached: true },
  'many-refs': { commits: 3, merges: 0, roots: 1, maxParents: 1, branches: ['feature-a', 'feature-b', 'main', 'release'], tags: ['nightly', 'v0.1.0', 'v0.2.0', 'v0.2.1-rc1'], detached: false },
  // The oldest commit of a shallow clone has its parents cut off, so it counts as a root.
  'shallow': { commits: 2, merges: 0, roots: 1, maxParents: 1, branches: ['main'], tags: [], detached: false },
};

// Recreates rootDir and builds every fixture in its own subfolder, returning name -> path.
export function buildAll(rootDir) {
  const root = resolve(rootDir);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  const paths = {};
  for (const [name, build] of Object.entries(BUILDERS)) {
    paths[name] = build(join(root, name));
  }
  return paths;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outDir = process.argv[2]
    ? resolve(process.argv[2])
    : resolve(dirname(fileURLToPath(import.meta.url)), '..', '.tmp', 'fixtures');
  for (const [name, path] of Object.entries(buildAll(outDir))) {
    console.log(`${name.padEnd(20)} ${path}`);
  }
}

import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

// Git does not accept Node's \\.\nul spelling of the null device on Windows.
const devNull = process.platform === 'win32' ? 'NUL' : '/dev/null';
const BASE_EPOCH = 1704067200; // 2024-01-01T00:00:00Z

// Builds the clean, deterministic environment every fixture git call runs in.
function fixtureEnv(step) {
  const when = `${BASE_EPOCH + step * 60} +0000`;
  return {
    ...process.env,
    GIT_CONFIG_GLOBAL: devNull,
    GIT_CONFIG_SYSTEM: devNull,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Fixture Author',
    GIT_AUTHOR_EMAIL: 'fixture@example.com',
    GIT_COMMITTER_NAME: 'Fixture Author',
    GIT_COMMITTER_EMAIL: 'fixture@example.com',
    GIT_AUTHOR_DATE: when,
    GIT_COMMITTER_DATE: when,
  };
}

const CLEAN_CONFIG = [
  '-c', 'init.defaultBranch=main',
  '-c', 'commit.gpgsign=false',
  '-c', 'tag.gpgsign=false',
  '-c', 'core.autocrlf=false',
];

// Runs git with the clean fixture environment in cwd and returns trimmed stdout.
export function runGit(cwd, args, step = 0) {
  const out = execFileSync('git', [...CLEAN_CONFIG, ...args], {
    cwd,
    env: fixtureEnv(step),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return out.trim();
}

// Creates an empty repository at dir and returns helpers that advance a one-minute-per-commit clock.
export function createRepo(dir) {
  mkdirSync(dir, { recursive: true });
  let step = 0;
  const git = (...args) => runGit(dir, args, step);
  const repo = {
    dir,
    git,
    commit(message) {
      step += 1;
      git('commit', '--allow-empty', '-q', '-m', message);
      return git('rev-parse', 'HEAD');
    },
    merge(message, ...refs) {
      step += 1;
      git('merge', '--no-ff', '--allow-unrelated-histories', '-q', '-m', message, ...refs);
      return git('rev-parse', 'HEAD');
    },
  };
  git('init', '-q');
  return repo;
}

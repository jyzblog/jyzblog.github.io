// Deploy contract tests: pin the exact remote-state behavior of the current
// deploy mechanism (whatever scripts.deploy in package.json points at).
//
// Before the gh-pages removal, the mechanism is the gh-pages binary; after
// removal it is scripts/deploy.mjs. These tests run the mechanism the same way
// package.json would (cwd = a temp work repo, origin = a fake bare remote) and
// pin the resulting REMOTE state — the gh-pages binary never touches the work
// repo's own checkout, it clones into a cache dir, commits there, and pushes:
//   - the gh-pages branch is created on the remote with the out/ files,
//     dotfiles included
//   - the commit message is "Updates" and the author comes from git config
//   - history accumulates across deploys
//   - a no-change deploy adds no new commit

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import {
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  existsSync,
  readFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = dirname(__dirname);

function git(args, cwd) {
  return execSync(`git ${args}`, { cwd, encoding: 'utf8' });
}

// Set up a temp work repo with a fake bare remote (absolute URL) and a
// package.json (the gh-pages binary requires one in cwd).
function setupRepo() {
  const tempDir = mkdtempSync(join(tmpdir(), 'deploy-test-'));
  const bareDir = join(tempDir, 'remote.git');
  const workDir = join(tempDir, 'work');
  const outDir = join(workDir, 'out');
  const cacheDir = join(tempDir, 'cache');

  mkdirSync(bareDir, { recursive: true });
  git(`init --bare -b main "${bareDir}"`, tempDir);
  mkdirSync(workDir, { recursive: true });
  git('init -b main work', tempDir);
  git('config user.email "test@example.com"', workDir);
  git('config user.name "Test User"', workDir);
  git(`remote add origin "${bareDir}"`, workDir);
  writeFileSync(join(workDir, 'package.json'), '{"name":"test","version":"1.0.0"}');
  writeFileSync(join(workDir, 'README.md'), '# Test\n');
  git('add .', workDir);
  git('commit -m "Initial commit"', workDir);

  return { tempDir, bareDir, workDir, outDir, cacheDir };
}

// Run the deploy mechanism declared in the repo's package.json scripts.deploy,
// with cwd = the temp work repo. Resolves the mechanism the same way npm does
// (local node_modules/.bin first) so no network access is ever needed.
function runDeploy(env) {
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));
  const deploy = pkg.scripts.deploy;
  // The mechanism is the last && segment; the echo lines only write dotfiles,
  // which these tests create directly in out/.
  const segments = deploy.split('&&').map((s) => s.trim());
  const mechanism = segments[segments.length - 1];

  let cmd;
  if (mechanism.startsWith('npx gh-pages') || mechanism.startsWith('gh-pages')) {
    const bin = join(repoRoot, 'node_modules', '.bin', 'gh-pages');
    assert.ok(existsSync(bin), 'expected the gh-pages binary to be installed');
    const rest = mechanism.replace(/^(npx\s+)?gh-pages\s*/, '');
    cmd = `"${bin}" ${rest}`;
  } else if (mechanism.startsWith('node scripts/') || mechanism.startsWith('node "scripts/')) {
    const script = mechanism.replace(/^node\s+"?scripts\//, join(repoRoot, 'scripts') + '/').replace(/"$/, '');
    cmd = `node "${script}"`;
  } else {
    assert.fail(`unknown deploy mechanism: ${mechanism}`);
  }

  return execSync(cmd, {
    cwd: env.workDir,
    encoding: 'utf8',
    env: { ...process.env, CACHE_DIR: env.cacheDir },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

// Inspect the remote gh-pages branch directly, without touching any checkout.
function remoteLog(bareDir) {
  return git(`--git-dir="${bareDir}" log gh-pages --format=%H`, bareDir).trim().split('\n').filter(Boolean);
}
function remoteFile(bareDir, path) {
  return git(`--git-dir="${bareDir}" show "gh-pages:${path}"`, bareDir);
}
function remoteFiles(bareDir) {
  return git(`--git-dir="${bareDir}" ls-tree -r --name-only gh-pages`, bareDir)
    .trim()
    .split('\n')
    .filter(Boolean)
    .sort();
}

test('deploy contract: first deploy creates the remote gh-pages branch with the out/ contents, dotfiles included', () => {
  const env = setupRepo();
  try {
    mkdirSync(env.outDir, { recursive: true });
    writeFileSync(join(env.outDir, 'index.html'), '<html></html>');
    writeFileSync(join(env.outDir, '.nojekyll'), '');
    writeFileSync(join(env.outDir, 'CNAME'), 'joeyzhou.com');
    mkdirSync(join(env.outDir, 'assets'), { recursive: true });
    writeFileSync(join(env.outDir, 'assets', 'style.css'), 'body {}');

    runDeploy(env);

    const files = remoteFiles(env.bareDir);
    assert.deepEqual(files, ['.nojekyll', 'CNAME', 'assets/style.css', 'index.html']);
    assert.equal(remoteFile(env.bareDir, 'CNAME'), 'joeyzhou.com');
    assert.equal(remoteFile(env.bareDir, 'index.html'), '<html></html>');

    const log = git(`--git-dir="${env.bareDir}" log gh-pages --format=%s`, env.bareDir);
    assert.equal(log.trim(), 'Updates');
    const author = git(`--git-dir="${env.bareDir}" log gh-pages --format="%an <%ae>"`, env.bareDir);
    assert.equal(author.trim(), 'Test User <test@example.com>');
  } finally {
    rmSync(env.tempDir, { recursive: true, force: true });
  }
});

test('deploy contract: history accumulates across deploys, latest content wins', () => {
  const env = setupRepo();
  try {
    mkdirSync(env.outDir, { recursive: true });
    writeFileSync(join(env.outDir, 'index.html'), '<html>version 1</html>');
    runDeploy(env);

    writeFileSync(join(env.outDir, 'index.html'), '<html>version 2</html>');
    runDeploy(env);

    const commits = remoteLog(env.bareDir);
    assert.equal(commits.length, 2, `expected 2 commits on the remote gh-pages branch, got ${commits.length}`);
    assert.equal(remoteFile(env.bareDir, 'index.html'), '<html>version 2</html>');
  } finally {
    rmSync(env.tempDir, { recursive: true, force: true });
  }
});

test('deploy contract: a no-change deploy adds no new commit', () => {
  const env = setupRepo();
  try {
    mkdirSync(env.outDir, { recursive: true });
    writeFileSync(join(env.outDir, 'index.html'), '<html></html>');
    runDeploy(env);

    const before = remoteLog(env.bareDir);
    runDeploy(env);
    const after = remoteLog(env.bareDir);
    assert.deepEqual(after, before, 'no-change deploy should not add a commit');
  } finally {
    rmSync(env.tempDir, { recursive: true, force: true });
  }
});

test('deploy contract: the work repo checkout is untouched by a deploy', () => {
  const env = setupRepo();
  try {
    mkdirSync(env.outDir, { recursive: true });
    writeFileSync(join(env.outDir, 'index.html'), '<html></html>');
    runDeploy(env);

    // the deploy mechanism works in a cache clone; the work repo stays on main
    const branch = git('branch --list', env.workDir);
    assert.ok(branch.includes('main'), 'work repo should still be on main');
    assert.ok(!branch.includes('gh-pages'), 'work repo should not have a gh-pages branch');
  } finally {
    rmSync(env.tempDir, { recursive: true, force: true });
  }
});
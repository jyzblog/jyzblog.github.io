// Publish out/ to the remote gh-pages branch using plain git.
//
// This replaces the gh-pages binary and reproduces its observable contract
// (pinned by tests/deploy.test.mjs):
//   - the remote gh-pages branch ends up holding exactly the contents of out/,
//     dotfiles included, and files removed from out/ are deleted from the
//     branch (dotfiles left over from a previous deploy are NOT removed, the
//     same quirk the binary has: its remove list comes from a glob that
//     excludes dotfiles while its copy list includes them)
//   - the commit message is "Updates" and the author comes from the git
//     config of the work repo, which is set as the clone's local config
//     before committing
//   - history accumulates across deploys; a no-change deploy adds no commit
//   - the work repo's own checkout is never touched: all writes happen in a
//     throwaway clone under the system temp dir
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const REMOTE = 'origin';
const BRANCH = 'gh-pages';
const MESSAGE = 'Updates';
const DEPTH = '1';

// Run a git command and report its exit code and output instead of throwing,
// so callers can branch on the exit code (the gh-pages binary does the same
// via promise rejection on non-zero exits).
function git(args, cwd) {
  try {
    const stdout = execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, stdout, stderr: '' };
  } catch (err) {
    return {
      code: typeof err.status === 'number' ? err.status : 1,
      stdout: typeof err.stdout === 'string' ? err.stdout : '',
      stderr: typeof err.stderr === 'string' ? err.stderr : '',
    };
  }
}

// The identity to commit with, read from the work repo's git config exactly
// like the binary's getUser(): null if either value is not set.
function getUser(cwd) {
  const name = git(['config', 'user.name'], cwd);
  const email = git(['config', 'user.email'], cwd);
  if (name.code !== 0 || email.code !== 0) {
    return null;
  }
  return { name: name.stdout.trim(), email: email.stdout.trim() };
}

// The binary resolves the repo URL from the work repo's config before
// cloning, and every failure mode surfaces one wrapped error.
function getRemoteUrl(remote, cwd) {
  const { code, stdout } = git(['config', '--get', `remote.${remote}.url`], cwd);
  const repo = code === 0 ? stdout.split(/[\n\r]/).shift() : '';
  if (!repo) {
    throw new Error(
      `Failed to get remote.${remote}.url (task must either be run in a git repository with a configured ${remote} remote or must be configured with the "repo" option).`,
    );
  }
  return repo;
}

// Recursively list files under dir, returned as paths relative to dir. With
// dot false, entries starting with "." are skipped, mirroring the two globs
// the binary uses: "**/*" with dot:true for the copy list and "." with
// dot:false for the remove list.
function walk(dir, base, { dot }) {
  const files = [];
  for (const name of readdirSync(dir)) {
    if (!dot && name.startsWith('.')) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      files.push(...walk(full, base, { dot }));
    } else {
      files.push(path.relative(base, full));
    }
  }
  return files;
}

function fail(err) {
  process.stderr.write(`${err.stack || err}\n`, () => process.exit(1));
}

function main() {
  const workDir = process.cwd();
  const basePath = path.resolve(workDir, 'out');

  let baseStat;
  try {
    baseStat = statSync(basePath);
  } catch (err) {
    throw err;
  }
  if (!baseStat.isDirectory()) {
    throw new Error('The "base" option must be an existing directory');
  }

  const files = walk(basePath, basePath, { dot: true });
  if (files.length === 0) {
    throw new Error('The pattern in the "src" property didn\'t match any files.');
  }

  const user = getUser(workDir);
  const repo = getRemoteUrl(REMOTE, workDir);
  const cloneDir = mkdtempSync(path.join(tmpdir(), 'gh-pages-deploy-'));

  try {
    // The binary tries the branch-specific shallow clone first and falls
    // back to a plain clone (e.g. when the branch doesn't exist yet).
    let { code, stderr } = git(
      ['clone', repo, cloneDir, '--branch', BRANCH, '--single-branch', '--origin', REMOTE, '--depth', DEPTH],
      workDir,
    );
    if (code !== 0) {
      ({ code, stderr } = git(['clone', repo, cloneDir, '--origin', REMOTE], workDir));
      if (code !== 0) {
        throw new Error(stderr || `git clone ${repo} failed`);
      }
    }

    git(['clean', '-f', '-d'], cloneDir);
    git(['fetch', REMOTE], cloneDir);

    const { code: lsCode } = git(['ls-remote', '--exit-code', '.', `${REMOTE}/${BRANCH}`], cloneDir);
    if (lsCode === 0) {
      // branch exists on remote, hard reset
      git(['checkout', BRANCH], cloneDir);
      git(['clean', '-f', '-d'], cloneDir);
      git(['reset', '--hard', `${REMOTE}/${BRANCH}`], cloneDir);
    } else if (lsCode === 2) {
      // branch doesn't exist, create an orphan
      git(['checkout', '--orphan', BRANCH], cloneDir);
    } else {
      throw new Error(`git ls-remote failed with code ${lsCode}`);
    }

    const tracked = walk(cloneDir, cloneDir, { dot: false });
    if (tracked.length > 0) {
      git(['rm', '--ignore-unmatch', '-r', '-f', '--', ...tracked], cloneDir);
    }

    for (const file of files) {
      const dest = path.join(cloneDir, file);
      mkdirSync(path.dirname(dest), { recursive: true });
      copyFileSync(path.join(basePath, file), dest);
    }

    git(['add', '.'], cloneDir);

    if (user) {
      git(['config', 'user.email', user.email], cloneDir);
      if (user.name) {
        git(['config', 'user.name', user.name], cloneDir);
      }
    }

    const { code: diffCode } = git(['diff-index', '--quiet', 'HEAD'], cloneDir);
    if (diffCode !== 0) {
      const { code: commitCode, stderr: commitErr } = git(['commit', '-m', MESSAGE], cloneDir);
      if (commitCode !== 0) {
        throw new Error(commitErr || 'git commit failed');
      }
    }

    const { code: pushCode, stderr: pushErr } = git(['push', '--tags', REMOTE, BRANCH], cloneDir);
    if (pushCode !== 0) {
      throw new Error(pushErr || 'git push failed');
    }
  } finally {
    rmSync(cloneDir, { recursive: true, force: true });
  }

  process.stdout.write('Published\n');
}

try {
  main();
} catch (err) {
  fail(err);
}
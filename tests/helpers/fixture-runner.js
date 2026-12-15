// Helper for testing the API against fixture files in a temp directory.
//
// lib/api.js computes postsDirectory from process.cwd() at module load, so to
// test with different fixtures we need to run a subprocess with a temp cwd.
//
// This helper creates a temp directory with a blog/posts/ subdirectory, writes
// the fixture files, runs a subprocess that reads them via lib/api.js, and
// returns the parsed result.

import { execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = dirname(dirname(__dirname));

/**
 * Run the API against fixture files and return the parsed result.
 *
 * @param {Object} fixtures - Map of filename to content
 * @param {string} slug - The slug to read (without .md)
 * @param {string[]} fields - The fields to extract
 * @returns {Object} The parsed post
 */
export function runApiWithFixtures(fixtures, slug, fields) {
  const tempDir = mkdtempSync(join(tmpdir(), 'fixture-test-'));
  
  try {
    // Create the blog/posts/ directory structure
    const postsDir = join(tempDir, 'blog', 'posts');
    mkdirSync(postsDir, { recursive: true });
    
    // Write the fixture files
    for (const [filename, content] of Object.entries(fixtures)) {
      writeFileSync(join(postsDir, filename), content);
    }
    
    // Write a script that reads the post via lib/api.js
    const scriptPath = join(tempDir, 'run-api.js');
    const script = `import { getPostBySlug } from '${join(repoRoot, 'lib', 'api.js')}';
const post = getPostBySlug(${JSON.stringify(slug)}, ${JSON.stringify(fields)});
console.log(JSON.stringify(post));
`;
    writeFileSync(scriptPath, script);
    
    // Run the script
    const result = execSync(`node ${scriptPath}`, {
      cwd: tempDir,
      encoding: 'utf8',
    });
    
    return JSON.parse(result);
  } finally {
    // Clean up the temp directory
    rmSync(tempDir, { recursive: true, force: true });
  }
}
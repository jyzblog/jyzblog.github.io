// Characterization tests: pin the exact output of the frontmatter parser.
//
// These tests capture the "before" behavior (gray-matter + js-yaml) so that
// when we swap in a native parser, we can prove there's no functional
// difference. The golden file tests/fixtures/api-golden.json contains a
// SHA-256 hash of the serialized output for every post in the corpus.
//
// The serialization is pinned by tests/helpers/serialize.js, which normalizes
// Date objects to ISO strings (so the golden file is timezone-independent).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAllPosts, getAllLabels, getPostBySlug, getPostSlugs } from '../lib/api.js';
import { serializePost, FIELDS } from './helpers/serialize.js';
import { runApiWithFixtures } from './helpers/fixture-runner.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const golden = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'api-golden.json'), 'utf8'));

test('golden master: getPostBySlug output matches expected hashes for all posts', () => {
  const slugs = getPostSlugs();
  assert.equal(slugs.length, Object.keys(golden).length, 'slug count mismatch');

  for (const [slug, expectedHash] of Object.entries(golden)) {
    const realSlug = slug.replace(/\.md$/, '');
    const post = getPostBySlug(realSlug, FIELDS);
    const serialized = serializePost(post, FIELDS);
    const hash = createHash('sha256').update(JSON.stringify(serialized)).digest('hex');
    assert.equal(hash, expectedHash, `hash mismatch for ${slug}`);
  }
});

test('golden master: getAllPosts returns the same posts (date formatted as locale string)', () => {
  const posts = getAllPosts(FIELDS);
  assert.equal(posts.length, Object.keys(golden).length, 'post count mismatch');

  // getAllPosts formats the date as a locale string, so we need to verify
  // that the other fields match the golden file.
  for (const post of posts) {
    const slug = post.slug + '.md';
    const goldenPost = getPostBySlug(post.slug, FIELDS);
    
    // Verify all fields except date (which is formatted differently)
    for (const field of FIELDS) {
      if (field === 'date' || field === 'slug') continue;
      assert.deepEqual(post[field], goldenPost[field], `field "${field}" mismatch for ${slug}`);
    }
    
    // Verify slug is present
    assert.equal(post.slug, goldenPost.slug, `slug mismatch`);
  }
});

test('golden master: getAllLabels collects all unique labels', () => {
  const posts = getAllPosts(['labels']);
  const labels = getAllLabels(posts);
  assert.ok(Array.isArray(labels));

  // Compute the expected labels from the golden file.
  const expectedLabels = new Set();
  for (const slug of Object.keys(golden)) {
    const realSlug = slug.replace(/\.md$/, '');
    const post = getPostBySlug(realSlug, ['labels']);
    if (post.labels && Array.isArray(post.labels)) {
      post.labels.forEach((label) => expectedLabels.add(label));
    }
  }

  assert.deepEqual(labels.sort(), [...expectedLabels].sort());
});

// ============================================================================
// Fixture edge-case tests
// ============================================================================
//
// These tests verify that the parser handles edge cases correctly, even if
// they don't appear in the actual corpus. The corpus has 170 posts, all with
// exactly 4 flat frontmatter keys (title, description, date, labels), no
// quoting or multiline values. But the parser should handle these edge cases
// correctly for robustness.

test('fixture: empty value is not exposed (null is falsy)', () => {
  const fixtures = {
    'test.md': '---\ntitle: \ndescription: Test\n---\n\nContent here\n',
  };
  
  const post = runApiWithFixtures(fixtures, 'test', ['title', 'description', 'content']);
  
  // Empty value becomes null in YAML, which is falsy, so getPostBySlug
  // doesn't expose it (the field remains undefined)
  assert.equal(post.title, undefined);
  assert.equal(post.description, 'Test');
  assert.equal(post.content, '\nContent here\n');
});

test('fixture: labels as array', () => {
  const fixtures = {
    'test.md': '---\ntitle: Test\ndescription: Test\ndate: 2024-09-19\nlabels: ["book", "tech"]\n---\n\nContent here\n',
  };
  
  const post = runApiWithFixtures(fixtures, 'test', ['title', 'description', 'date', 'labels', 'content']);
  
  assert.equal(post.title, 'Test');
  assert.equal(post.description, 'Test');
  // The fixture runner returns a JSON-serialized object, so date is a string
  assert.equal(post.date, '2024-09-19T00:00:00.000Z');
  assert.deepEqual(post.labels, ['book', 'tech']);
  assert.equal(post.content, '\nContent here\n');
});

test('fixture: quoted value', () => {
  const fixtures = {
    'test.md': '---\ntitle: "A: B"\ndescription: Test\n---\n\nContent here\n',
  };
  
  const post = runApiWithFixtures(fixtures, 'test', ['title', 'description', 'content']);
  
  // Quoted value should be unquoted
  assert.equal(post.title, 'A: B');
  assert.equal(post.description, 'Test');
  assert.equal(post.content, '\nContent here\n');
});

test('fixture: CRLF line endings', () => {
  const fixtures = {
    'test.md': '---\r\ntitle: Test\r\ndescription: Test\r\n---\r\n\r\nContent here\r\n',
  };
  
  const post = runApiWithFixtures(fixtures, 'test', ['title', 'description', 'content']);
  
  assert.equal(post.title, 'Test');
  assert.equal(post.description, 'Test');
  // CRLF after the closing fence should be preserved
  assert.equal(post.content, '\r\nContent here\r\n');
});

test('fixture: unclosed fence causes YAML parse error', () => {
  const fixtures = {
    'test.md': '---\ntitle: Test\ndescription: Test\n\nContent here\n',
  };
  
  // An unclosed fence (no closing ---) causes the parser to try to parse
  // everything as YAML, which fails with a YAML exception
  assert.throws(() => {
    runApiWithFixtures(fixtures, 'test', ['title', 'description', 'content']);
  }, /YAMLException/);
});

test('fixture: no frontmatter treats everything as content', () => {
  const fixtures = {
    'test.md': '# Just markdown\n\nContent here\n',
  };
  
  const post = runApiWithFixtures(fixtures, 'test', ['title', 'description', 'content']);
  
  // No frontmatter means all fields are undefined
  assert.equal(post.title, undefined);
  assert.equal(post.description, undefined);
  // The entire file is treated as content
  assert.equal(post.content, '# Just markdown\n\nContent here\n');
});

test('fixture: multiline value (newlines become spaces)', () => {
  const fixtures = {
    'test.md': '---\ntitle: "A multiline\n  value"\ndescription: Test\n---\n\nContent here\n',
  };
  
  const post = runApiWithFixtures(fixtures, 'test', ['title', 'description', 'content']);
  
  // YAML multiline quoted strings have newlines converted to spaces
  assert.equal(post.title, 'A multiline value');
  assert.equal(post.description, 'Test');
  assert.equal(post.content, '\nContent here\n');
});
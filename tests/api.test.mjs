import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getAllPosts, getAllLabels, getPostBySlug } from '../lib/api.js';

test('getPostBySlug returns only requested fields', () => {
  const post = getPostBySlug('2024-09-19', ['title', 'slug']);
  assert.equal(post.slug, '2024-09-19');
  assert.ok(typeof post.title === 'string' && post.title.length > 0);
  assert.ok(!('content' in post));
  assert.ok(!('description' in post));
});

test('getPostBySlug strips the .md suffix from the slug argument', () => {
  const post = getPostBySlug('2024-09-19.md', ['slug']);
  assert.equal(post.slug, '2024-09-19');
});

test('getPostBySlug returns the post body on every read', () => {
  // pages/writings/[slug].js parses each file while listing paths, then again
  // for the body. A second read must still be the body.
  getAllPosts(['slug']);
  const first = getPostBySlug('2026-02-04', ['content']);
  const second = getPostBySlug('2026-02-04', ['content']);
  assert.equal(first.content.startsWith('---'), false);
  assert.equal(second.content, first.content);
});

test('getAllPosts returns posts sorted by date descending', () => {
  const posts = getAllPosts(['title', 'date', 'slug']);
  assert.ok(posts.length > 0, 'expected at least one post');

  const times = posts.map((p) => new Date(p.date).getTime());
  for (const t of times) {
    assert.ok(!Number.isNaN(t), 'unparseable date');
  }
  for (let i = 1; i < times.length; i++) {
    assert.ok(
      times[i - 1] >= times[i],
      `posts not sorted: "${posts[i - 1].slug}" (${posts[i - 1].date}) before "${posts[i].slug}" (${posts[i].date})`,
    );
  }
});

test('getAllPosts formats dates as "Month D, YYYY"', () => {
  const posts = getAllPosts(['date']);
  for (const post of posts) {
    assert.match(
      post.date,
      /^[A-Z][a-z]+ \d{1,2}, \d{4}$/,
      `bad date format: ${post.date}`,
    );
  }
});

test('getAllLabels collects and sorts unique labels', () => {
  const posts = getAllPosts(['labels']);
  const labels = getAllLabels(posts);
  assert.ok(Array.isArray(labels));

  const expected = [...new Set(posts.flatMap((p) => p.labels ?? []))].sort();
  assert.deepEqual(labels, expected);
});

test('getAllLabels returns empty array when no labels exist', () => {
  assert.deepEqual(getAllLabels([]), []);
  assert.deepEqual(getAllLabels([{ title: 'no labels' }]), []);
});
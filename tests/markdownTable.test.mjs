import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import { remarkPlugins } from '../lib/markdownRender.js';

test('the post page renders markdown with the shared plugins', () => {
  const src = readFileSync(new URL('../pages/writings/[slug].js', import.meta.url), 'utf8');
  assert.match(src, /remarkPlugins=\{remarkPlugins\}/);
});

test('pipe tables render as html tables', () => {
  const md = [
    '| Quadrant | Trait Balance |',
    '| --- | --- |',
    '| **High Warmth / Low Competence** | Warm |',
  ].join('\n');
  const html = renderToStaticMarkup(
    createElement(ReactMarkdown, { remarkPlugins }, md),
  );
  assert.match(html, /<table>/);
  assert.match(html, /<th>Quadrant<\/th>/);
  assert.match(html, /<td><strong>High Warmth \/ Low Competence<\/strong><\/td>/);
  assert.doesNotMatch(html, /\| Quadrant \|/);
});

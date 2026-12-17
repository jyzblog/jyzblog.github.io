import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

test('pipe tables render as html tables', () => {
  const md = [
    '| Quadrant | Trait Balance |',
    '| --- | --- |',
    '| **High Warmth / Low Competence** | Warm |',
  ].join('\n');
  const html = renderToStaticMarkup(
    createElement(ReactMarkdown, { remarkPlugins: [remarkGfm] }, md),
  );
  assert.match(html, /<table>/);
  assert.match(html, /<th>Quadrant<\/th>/);
  assert.match(html, /<td><strong>High Warmth \/ Low Competence<\/strong><\/td>/);
  assert.doesNotMatch(html, /\| Quadrant \|/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import { extractHeadings } from '../lib/markdownToHtml.js';
import { remarkPlugins } from '../lib/markdownRender.js';

function renderedHeadingText(md) {
  const html = renderToStaticMarkup(
    createElement(ReactMarkdown, { remarkPlugins }, md),
  );
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

test('extracts headings with level, text and id', () => {
  const result = extractHeadings('# Title\n\n## Chapter One\n\ntext');
  assert.deepEqual(result, [
    { level: 1, text: 'Title', id: 'title' },
    { level: 2, text: 'Chapter One', id: 'chapter-one' },
  ]);
});

test('ignores lines inside fenced code blocks', () => {
  const md = [
    '# Real heading',
    '',
    '```python',
    '# not a heading',
    '## also not',
    '```',
    '',
    '~~~',
    '### neither is this',
    '~~~',
    '',
    '## Real second',
  ].join('\n');
  const result = extractHeadings(md);
  assert.deepEqual(result.map((h) => h.text), ['Real heading', 'Real second']);
});

test('a hash without a space is not a heading', () => {
  assert.deepEqual(extractHeadings('#hashtag\n#notheading'), []);
});

test('duplicate heading texts get unique ids', () => {
  const result = extractHeadings('# Conclusion\n\n## Conclusion\n\n## Conclusion');
  assert.deepEqual(
    result.map((h) => h.id),
    ['conclusion', 'conclusion-1', 'conclusion-2'],
  );
  assert.equal(new Set(result.map((h) => h.id)).size, 3);
});

test('non-ascii heading text keeps its id', () => {
  const result = extractHeadings('## 价值投资');
  assert.equal(result.length, 1);
  assert.equal(result[0].id, '价值投资');
});

test('handles empty and null input', () => {
  assert.deepEqual(extractHeadings(''), []);
  assert.deepEqual(extractHeadings(undefined), []);
  assert.deepEqual(extractHeadings(null), []);
});

test('trailing hashes in atx headings are stripped', () => {
  const result = extractHeadings('## Closed ##');
  assert.equal(result[0].text, 'Closed');
  assert.equal(result[0].id, 'closed');
});

test('escaped list markers match the rendered heading', () => {
  const md = '### 1\\. Lean Like a Leader';
  const result = extractHeadings(md);
  assert.equal(result[0].text, '1. Lean Like a Leader');
  assert.equal(result[0].id, '1-lean-like-a-leader');
  assert.equal(renderedHeadingText(md), result[0].text);
});

test('heading emphasis and entities are plain text', () => {
  const bold = '### **Studio Environment & Personal Space**';
  const entity = '### 2\\. Self-Comfort (Self-Soothing &amp; Preening)';
  assert.equal(extractHeadings(bold)[0].text, 'Studio Environment & Personal Space');
  assert.equal(renderedHeadingText(bold), extractHeadings(bold)[0].text);
  assert.equal(
    extractHeadings(entity)[0].text,
    '2. Self-Comfort (Self-Soothing & Preening)',
  );
  assert.equal(renderedHeadingText(entity), extractHeadings(entity)[0].text);
});
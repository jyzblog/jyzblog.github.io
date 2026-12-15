import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  markdownToSpeech,
  splitMarkdownByH1,
} from '../lib/markdownToSpeech.js';

test('markdownToSpeech joins title, date and stripped body', () => {
  const result = markdownToSpeech('Body text', {
    title: 'My Title',
    dateLine: '*Author | January 1, 2020*',
  });
  assert.equal(result, 'My Title\n\nAuthor | January 1, 2020\n\nBody text');
});

test('handles empty metadata', () => {
  assert.equal(markdownToSpeech(''), '');
  assert.equal(markdownToSpeech('   '), '');
});

test('removes fenced code blocks entirely', () => {
  const result = markdownToSpeech(
    'Before\n\n```js\nconst x = 1;\n```\n\nAfter',
  );
  assert.equal(result, 'Before\n\nAfter');
  assert.ok(!result.includes('const'));
});

test('removes tilde fenced code blocks', () => {
  const result = markdownToSpeech('Before\n\n~~~py\nprint(1)\n~~~\n\nAfter');
  assert.ok(!result.includes('print'));
});

test('keeps inline code and link labels, drops link urls', () => {
  const result = markdownToSpeech('See [`code`](https://example.com) and [label](https://example.com).');
  assert.ok(result.includes('code'));
  assert.ok(result.includes('label'));
  assert.ok(!result.includes('https://'));
});

test('image alt text is kept, image urls are not', () => {
  const result = markdownToSpeech('![alt text](https://example.com/img.png)');
  assert.equal(result, 'alt text');
});

test('strips headings, quotes, list markers and emphasis', () => {
  const input = ['# Head', '> quote', '- item', '1. numbered', '**bold**'].join('\n');
  const result = markdownToSpeech(input);
  assert.ok(!result.includes('#'));
  assert.ok(!result.includes('**'));
  assert.ok(result.includes('Head'));
  assert.ok(result.includes('quote'));
  assert.ok(result.includes('item'));
});

test('splitMarkdownByH1 splits on h1 only, keeping the heading line', () => {
  const md = '# First\n\ndelta one\n\n# Second\n\n## nested not a split\n\nbody two';
  const result = splitMarkdownByH1(md);
  assert.equal(result.length, 2);
  assert.equal(result[0].title, 'First');
  assert.ok(result[0].markdown.startsWith('# First'));
  assert.ok(result[0].markdown.includes('delta one'));
  assert.equal(result[1].title, 'Second');
  assert.ok(result[1].markdown.includes('nested not a split'));
});

test('splitMarkdownByH1 returns empty array for empty input', () => {
  assert.deepEqual(splitMarkdownByH1(''), []);
  assert.deepEqual(splitMarkdownByH1(undefined), []);
});
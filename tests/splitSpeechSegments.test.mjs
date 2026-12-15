import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitSpeechSegments } from '../lib/ttsEngine.js';

const MAX = 220;

test('returns no segments for empty or whitespace input', () => {
  assert.deepEqual(splitSpeechSegments(''), []);
  assert.deepEqual(splitSpeechSegments('   '), []);
  assert.deepEqual(splitSpeechSegments(undefined), []);
});

test('splits on sentence boundaries', () => {
  const result = splitSpeechSegments('One two. Three four! Five six?');
  assert.deepEqual(result, ['One two.', 'Three four!', 'Five six?']);
});

test('collapses whitespace between words', () => {
  assert.deepEqual(splitSpeechSegments('Hello\n\n  world'), ['Hello world']);
});

test('short text stays a single segment', () => {
  assert.deepEqual(splitSpeechSegments('Hi there.'), ['Hi there.']);
});

test('splits long sentences at clause boundaries and respects the max length', () => {
  const words = 'word '.repeat(200).trim(); // one very long sentence, 1000 chars
  const result = splitSpeechSegments(words);
  assert.ok(result.length > 1, 'expected multiple segments');
  for (const segment of result) {
    assert.ok(segment.length <= MAX, `segment too long: ${segment.length}`);
  }
  // no content is lost
  assert.equal(result.join(' ').replace(/\s+/g, ' ').trim(), words);
});

test('segments never exceed the max length even without clause boundaries', () => {
  const result = splitSpeechSegments('a'.repeat(1000));
  assert.ok(result.length >= 5);
  for (const segment of result) {
    assert.ok(segment.length <= MAX);
  }
});

test('trailing punctuation like quotes does not break splitting', () => {
  const result = splitSpeechSegments('He said "stop." Then left.');
  assert.deepEqual(result, ['He said "stop."', 'Then left.']);
});
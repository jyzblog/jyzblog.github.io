// Native frontmatter parser to replace gray-matter + js-yaml.
//
// This module reproduces the observable behavior of the pipeline it replaces
// for the frontmatter subset this blog uses: a flat mapping of scalar values
// (plain scalars, quoted scalars, flow sequences, dates) with single-line
// values, plus the multi-line quoted scalars the characterization tests pin.
//
// Two behaviors of the old pipeline are part of its public contract and are
// reproduced here:
//
//  1. gray-matter caches parse results by file content, so two calls with
//     identical content share the same `data` object (and its nested
//     arrays/dates). The cache below reproduces that.
//
//  2. YAML errors surface as exceptions named "YAMLException" (the js-yaml
//     error class name), with the message prefixed by the reason and
//     followed by the position in the document.
//
// Known deviations (unreachable via the corpus and the pinned tests):
//  - no escape sequences inside quoted scalars (\" etc. are literal)
//  - no trailing-comment stripping in plain scalars ("a # b" keeps the #)
//  - no multi-line plain scalars (a no-colon line throws instead of
//    continuing the previous value)
//  - no flow mappings ({a: b}), anchors/aliases, tags, or non-padded/timestamp
//    date variants (only YYYY-MM-DD becomes a Date, as in the corpus)

const cache = new Map();

/**
 * Parse frontmatter from a markdown string: { data, content }.
 *
 * Mirrors gray-matter's caching: identical content strings share the same
 * `data` object, so nested values (arrays, dates) are instance-identical
 * across calls.
 */
export function parse(str) {
  if (str === '') {
    return { data: {}, content: '' };
  }

  // gray-matter strips the BOM before parsing (utils.toString -> strip-bom-string)
  if (str.charCodeAt(0) === 0xfeff) {
    str = str.slice(1);
    if (str === '') {
      return { data: {}, content: '' };
    }
  }

  const cached = cache.get(str);
  if (cached) {
    return { data: cached, content: str };
  }

  const result = parseMatter(str);
  cache.set(str, result.data);
  return result;
}

function parseMatter(str) {
  // gray-matter: if the string doesn't start with '---', it has no frontmatter
  if (!str.startsWith('---')) {
    return { data: {}, content: str };
  }

  // gray-matter: if the char at index 3 is '-', it's not a fence (e.g. '----')
  if (str.charAt(3) === '-') {
    return { data: {}, content: str };
  }

  // strip the opening delimiter
  str = str.slice(3);

  // the closing fence is '\n---'; if there is none, the whole remainder is
  // treated as frontmatter and the content is empty
  const closeIndex = str.indexOf('\n---');
  if (closeIndex === -1) {
    return { data: parseYaml(str), content: '' };
  }

  const data = parseYaml(str.slice(0, closeIndex));

  // gray-matter strips one leading line ending from the content
  let content = str.slice(closeIndex + 4); // skip the '\n---'
  if (content[0] === '\r') content = content.slice(1);
  if (content[0] === '\n') content = content.slice(1);

  return { data, content };
}

// ============================================================================
// YAML subset parser
// ============================================================================

function parseYaml(yaml) {
  const data = {};
  const lines = yaml.split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // skip empty lines and comments
    if (trimmed === '' || trimmed.startsWith('#')) {
      i++;
      continue;
    }

    const colonIndex = line.indexOf(':');
    if (colonIndex === -1) {
      throw yamlError(
        'can not read a block mapping entry; a multiline key may not be an implicit key',
        i + 1,
        1
      );
    }

    const key = line.slice(0, colonIndex).trim();
    const value = line.slice(colonIndex + 1).trim();

    if (value === '') {
      // an empty value is a null scalar
      data[key] = null;
      i++;
    } else if (value.startsWith('[') && value.endsWith(']')) {
      data[key] = parseFlowSequence(value);
      i++;
    } else if (value.startsWith('"') || value.startsWith("'")) {
      const parsed = parseQuotedScalar(lines, i, value);
      data[key] = parsed.value;
      i = parsed.next;
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      // a bare date is a timestamp scalar; js-yaml resolves it to a Date
      // (date-only ISO strings parse as UTC midnight)
      data[key] = new Date(value);
      i++;
    } else {
      // plain scalar: leading/trailing whitespace is not part of the value,
      // and quotes are only special at the start of a scalar
      data[key] = value;
      i++;
    }
  }

  return data;
}

/**
 * Parse a flow sequence: ["a", "b"] -> ['a', 'b'].
 * Commas inside quoted elements do not split; a quote only starts a quoted
 * element at the start of the element.
 */
function parseFlowSequence(value) {
  const inner = value.slice(1, -1);
  const items = [];
  let current = '';
  let quote = null;

  for (const ch of inner) {
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
    } else if ((ch === '"' || ch === "'") && current === '') {
      quote = ch;
      current += ch;
    } else if (ch === ',') {
      items.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current !== '' || items.length > 0) items.push(current);

  return items.map((item) => {
    const token = item.trim();
    if (
      token.length >= 2 &&
      ((token.startsWith('"') && token.endsWith('"')) ||
        (token.startsWith("'") && token.endsWith("'")))
    ) {
      return token.slice(1, -1);
    }
    return token;
  });
}

/**
 * Parse a quoted scalar, which may span multiple lines. Line breaks fold to
 * spaces; a blank line becomes a newline. Returns { value, next }, where
 * `next` is the index of the first line after the scalar.
 */
function parseQuotedScalar(lines, startIdx, firstValue) {
  const quote = firstValue[0];
  let text = firstValue.slice(1);
  let i = startIdx;

  // find the closing quote on the first line (after the opening quote)
  let close = firstValue.indexOf(quote, 1);
  if (close !== -1) {
    // `text` has the opening quote stripped, but `close` indexes `firstValue`
    return { value: text.slice(0, close - 1), next: startIdx + 1 };
  }

  // the opening quote doesn't close on this line: consume continuation lines
  let pendingBreak = false; // a previous line was blank: fold to a newline, not a space
  i++;
  while (i < lines.length) {
    const line = lines[i].trim();

    if (line === '') {
      text += '\n';
      pendingBreak = true;
      i++;
      continue;
    }

    const close = line.indexOf(quote);
    const piece = close === -1 ? line : line.slice(0, close);
    text += (pendingBreak || text === '' ? '' : ' ') + piece;
    pendingBreak = false;

    if (close !== -1) {
      return { value: text, next: i + 1 };
    }
    i++;
  }

  throw yamlError('unexpected end of quoted scalar', i + 1, 1);
}

function yamlError(reason, line, column) {
  const err = new Error(`${reason} at line ${line}, column ${column}`);
  err.name = 'YAMLException';
  return err;
}
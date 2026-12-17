function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/(^-|-$)/g, '');
}

/**
 * Extract headings from markdown, skipping lines inside fenced code blocks.
 * Duplicate heading texts get unique ids ("section", "section-1", ...),
 * matching GitHub's anchor behavior.
 *
 * @param {string} markdown
 * @returns {{ level: number, text: string, id: string }[]}
 */
export function extractHeadings(markdown) {
  const headings = [];
  const seenIds = new Map();
  let inFence = false;

  for (const line of (markdown || '').split('\n')) {
    const trimmed = line.trim();

    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const match = trimmed.match(/^(#{1,6})\s+(.+?)\s*$/);
    if (!match) continue;

    // Plain text, as react-markdown renders it. Escapes, entities, and
    // emphasis markers stay in the source so the line is a heading, not a list.
    const text = match[2]
      .replace(/\s+#+\s*$/, '')
      .replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, '$1')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/__(.+?)__/g, '$1')
      .trim();
    if (!text) continue;

    let id = slugify(text) || 'section';
    const count = seenIds.get(id) ?? 0;
    seenIds.set(id, count + 1);
    if (count > 0) id = `${id}-${count}`;

    headings.push({
      level: match[1].length,
      text,
      id,
    });
  }

  return headings;
}
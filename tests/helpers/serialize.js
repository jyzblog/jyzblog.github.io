// Shared serialization for the characterization tests.
//
// getPostBySlug/getAllPosts return a plain object whose `date` is a Date
// object (js-yaml turns `2024-09-19` into a UTC-midnight Date). To pin the
// exact bytes the old gray-matter pipeline produced — and to keep the golden
// fixture timezone-independent — every value is normalized to JSON primitives:
// Dates become ISO strings, everything else passes through.

export function serializePost(post, fields) {
  const out = {};
  for (const field of fields) {
    if (!(field in post)) continue;
    const value = post[field];
    out[field] = value instanceof Date ? value.toISOString() : value;
  }
  return out;
}

export const FIELDS = ['title', 'description', 'date', 'labels', 'slug', 'content'];
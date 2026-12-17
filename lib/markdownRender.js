import remarkGfm from 'remark-gfm';

// Shared with the post page and the render tests. Tables stay plain text
// if this list drops remark-gfm.
export const remarkPlugins = [remarkGfm];

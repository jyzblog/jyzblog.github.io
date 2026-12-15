import fs from 'fs';
import { join } from 'path';
import { parse } from './frontmatter.js';

const postsDirectory = join(process.cwd(), 'blog/posts');

export function getPostSlugs() {
  return fs.readdirSync(postsDirectory);
}

export function getPostBySlug(slug, fields) {
  const realSlug = slug?.replace(/\.md$/, '');
  const fullPath = join(postsDirectory, `${realSlug}.md`);
  const fileContents = fs.readFileSync(fullPath, 'utf8');
  const { data, content } = parse(fileContents);

  const items = {};

  // Ensure only the minimal needed data is exposed
  fields.forEach((field) => {
    if (field === 'slug') {
      items[field] = realSlug;
    }
    if (field === 'content') {
      items[field] = content;
    }

    if (data[field]) {
      items[field] = data[field];
    }
  });

  return items;
}

export function getAllPosts(fields = []) {
  const slugs = getPostSlugs();
  const posts = slugs
    .map((slug) => getPostBySlug(slug, fields))
    // sort posts by date in descending order
    .sort((post1, post2) =>
      post1.date > post2.date ? -1 : post1.date < post2.date ? 1 : 0
    )
    .map((p) => {
      const newPost = { ...p };
      const options = { year: 'numeric', month: 'long', day: 'numeric' };
      newPost.date = p.date?.toLocaleDateString('en-US', options);
      return newPost;
    });
  return posts;
}

export function getAllLabels(posts) {
  const labelSet = new Set();
  posts.forEach(post => {
    if (post.labels && Array.isArray(post.labels)) {
      post.labels.forEach(label => labelSet.add(label));
    }
  });
  return Array.from(labelSet).sort();
}

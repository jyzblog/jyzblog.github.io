import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { EOL, tmpdir } from "node:os";
import path from "node:path";

const rl = createInterface({
  input: process.stdin,
  output: process.stdout,
});

// Buffer incoming lines with a persistent listener instead of relying on
// question()'s one-shot listener: a piped stdin can deliver several lines in
// one chunk, and lines emitted before the next question subscribes would
// otherwise be lost.
const pending = [];
let wake = null;
rl.on("line", (line) => {
  if (wake) {
    const resolve = wake;
    wake = null;
    resolve(line);
  } else {
    pending.push(line);
  }
});

function nextLine() {
  if (pending.length > 0) {
    return Promise.resolve(pending.shift());
  }
  return new Promise((resolve) => {
    wake = resolve;
  });
}

// Ask a question until the answer passes validation, re-asking with the
// message the validator returns (mirrors the validate option of the
// inquirer prompts this script used to use).
async function ask(message, validate) {
  for (;;) {
    process.stdout.write(`${message} `);
    const value = await nextLine();
    const result = validate(value);
    if (result === true) {
      return value;
    }
    console.log(result);
  }
}

// Open the user's editor on a temp file and return its contents once the
// editor closes, re-opening on invalid content (mirrors inquirer's editor
// prompt with waitUserInput).
async function askEditor(message, validate) {
  // ponytail: whitespace split. Quoted paths in EDITOR need a real parser.
  const [cmd, ...editorArgs] = (process.env.VISUAL || process.env.EDITOR || "vim")
    .trim()
    .split(/\s+/);
  for (;;) {
    console.log(message);
    const file = path.join(
      tmpdir(),
      `post-content-${process.pid}-${Date.now()}.md`,
    );
    writeFileSync(file, "");
    try {
      await new Promise((resolve, reject) => {
        const child = spawn(cmd, [...editorArgs, file], { stdio: "inherit" });
        child.on("error", reject);
        child.on("close", resolve);
      });
      const text = readFileSync(file, "utf8");
      const result = validate(text);
      if (result === true) {
        return text;
      }
      console.log(result);
    } finally {
      rmSync(file, { force: true });
    }
  }
}

async function createPost() {
  const bookTitle = await ask("Enter the book title:", function (value) {
    if (value.length) {
      return true;
    }
    return "Please enter the note title.";
  });

  const author = await ask("Enter the author:", function (value) {
    if (value.length) {
      return true;
    }
    return "Please enter the author";
  });

  const content = await askEditor(
    "Enter the content of the post (opens in your default editor):",
    function (text) {
      if (text.split(EOL).length < 2) {
        return "Must be at least 2 lines.";
      }
      return true;
    },
  );

  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  const date = `${year}-${month}-${day}`;
  const filename = `${date}.md`;
  const filepath = path.join("blog", "posts", filename);

  if (existsSync(filepath)) {
    console.error(
      `Error: A post with the filename ${filename} already exists.`,
    );
    return;
  }

  const postTitle = `Notes - ${bookTitle}`;
  const description = `Excerpts from "${bookTitle}" by ${author}`;

  const frontmatter = `---
title: ${postTitle}
description: ${description}
date: ${date}
labels: ["book"]
---
`;

  const postContent = frontmatter + content;

  writeFileSync(filepath, postContent);

  console.log(`Successfully created post at ${filepath}`);
}

createPost().then(
  () => rl.close(),
  (err) => {
    rl.close();
    throw err;
  },
);
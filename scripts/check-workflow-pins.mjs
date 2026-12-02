#!/usr/bin/env node
/**
 * J15-T2: every third-party `uses:` must reference a 40-char commit SHA.
 * J15-T3: default workflow permissions must be read-only (contents: read).
 *
 * Accepts optional directory args (for fixture probes). Default: .github/workflows
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const roots = process.argv.slice(2).length
  ? process.argv.slice(2).map((p) => join(process.cwd(), p))
  : [join(process.cwd(), ".github", "workflows")];
const SHA = /^[0-9a-f]{40}$/i;

function listYaml(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) listYaml(p, out);
    else if (/\.ya?ml$/i.test(name)) out.push(p);
  }
  return out;
}

let failed = false;
let fileCount = 0;

for (const root of roots) {
  const files = listYaml(root);
  fileCount += files.length;

  for (const file of files) {
    const raw = readFileSync(file, "utf8");
    const text = raw.replace(/\r\n/g, "\n");
    const rel = file.replace(process.cwd() + "\\", "").replace(process.cwd() + "/", "");

    // Workflow-level permissions must include contents: read
    // eslint-disable-next-line security/detect-unsafe-regex -- runs on our own workflow files only
    const wfPermBlock = text.match(/^permissions:\n((?:[ \t]+.+\n)+)/m);
    const wfPermInline = text.match(/^permissions:\s*\{([^}]+)\}/m);
    const wfPermText = wfPermBlock?.[1] ?? wfPermInline?.[1] ?? "";
    if (!wfPermText || !/contents:\s*read/.test(wfPermText)) {
      console.error(`${rel}: missing default permissions contents: read`);
      failed = true;
    }

    // Reject job-level write-all
    if (/permissions:\s*write-all\b/i.test(text)) {
      console.error(`${rel}: permissions: write-all is forbidden`);
      failed = true;
    }

    // Match `uses:` whether or not it shares the list item dash with `name:`
    // eslint-disable-next-line security/detect-unsafe-regex -- runs on our own workflow files only
    const uses = [...text.matchAll(/^\s*(?:-\s*)?uses:\s*([^\s#]+)/gm)];
    if (uses.length === 0 && text.includes("uses:")) {
      console.error(`${rel}: found uses: but failed to parse any references`);
      failed = true;
    }
    for (const m of uses) {
      const ref = m[1];
      if (ref.startsWith("./") || ref.startsWith(".\\")) continue;
      if (ref.startsWith("docker://")) continue;
      const at = ref.lastIndexOf("@");
      if (at < 0) {
        console.error(`${rel}: unpinned uses: ${ref}`);
        failed = true;
        continue;
      }
      const pin = ref.slice(at + 1);
      if (!SHA.test(pin)) {
        console.error(`${rel}: uses not SHA-pinned: ${ref}`);
        failed = true;
      }
    }
  }
}

if (failed) {
  process.exit(1);
}
console.log(`ok: ${fileCount} workflow(s) SHA-pinned with read-only default permissions`);

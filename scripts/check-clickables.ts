import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { HOVER_PRIMITIVES, classHasHover, suggestedHover } from "../src/lib/hover-classes";

const root = path.resolve(import.meta.dirname, "..");

function walk(dir: string, files: string[]) {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry.startsWith(".")) continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else if (entry.endsWith(".tsx")) files.push(full);
  }
}

function lineOf(source: string, index: number) {
  return source.slice(0, index).split("\n").length;
}

function readTag(source: string, start: number) {
  let i = start;
  let quote: "'" | '"' | "`" | null = null;
  let brace = 0;
  let paren = 0;
  while (i < source.length) {
    const char = source[i];
    if (quote) {
      if (char === "\\") {
        i += 2;
        continue;
      }
      if (char === quote) quote = null;
      i += 1;
      continue;
    }
    if (char === "'" || char === '"' || char === "`") {
      quote = char;
      i += 1;
      continue;
    }
    if (char === "{") brace += 1;
    else if (char === "}") brace = Math.max(0, brace - 1);
    else if (char === "(") paren += 1;
    else if (char === ")") paren = Math.max(0, paren - 1);
    else if (char === ">" && brace === 0 && paren === 0) return source.slice(start, i);
    i += 1;
  }
  return null;
}

function classNameOf(attrs: string) {
  const literal = attrs.match(/className\s*=\s*"([^"]*)"/);
  if (literal) return literal[1];
  const template = attrs.match(/className\s*=\s*\{`([^`]*)`/);
  if (template) return template[1];
  const expression = attrs.match(/className\s*=\s*\{([\s\S]*?)\}/);
  if (!expression) return "";
  return [...expression[1].matchAll(/["'`]([^"'`]*)["'`]/g)].map((match) => match[1]).join(" ");
}

function clickable(tag: string, attrs: string) {
  if (HOVER_PRIMITIVES.has(tag)) return false;
  if (/\bdisabled(?:\s|=)/.test(attrs) && !/disabled=\{/.test(attrs)) return false;
  if (tag === "Link" || tag === "a") return /\bhref\s*=/.test(attrs);
  if (tag === "button" || tag === "summary" || tag === "select") return true;
  return /\bonClick\s*=/.test(attrs) && /^[a-z]/.test(tag);
}

const files: string[] = [];
walk(path.join(root, "src"), files);
const findings: { file: string; line: number; tag: string; suggestion: string }[] = [];

for (const file of files) {
  const source = readFileSync(file, "utf8");
  const open = /<([A-Za-z][\w.]*)/g;
  for (const match of source.matchAll(open)) {
    const tag = match[1];
    const attrs = readTag(source, match.index + match[0].length);
    if (attrs == null || !clickable(tag, attrs)) continue;
    const className = classNameOf(attrs);
    if (classHasHover(className)) continue;
    if (/className\s*=\s*\{[A-Za-z_]/.test(attrs)) continue;
    findings.push({
      file: path.relative(root, file),
      line: lineOf(source, match.index),
      tag,
      suggestion: suggestedHover(tag, className),
    });
  }
}

if (findings.length === 0) {
  console.log("check-clickables: ok");
  process.exit(0);
}

console.log(`check-clickables: ${findings.length} clickable${findings.length === 1 ? "" : "s"} without a hover utility (warn)`);
for (const finding of findings.slice(0, 40)) {
  console.log(`${finding.file}:${finding.line} <${finding.tag}> suggested ${finding.suggestion}`);
}
if (findings.length > 40) console.log(`… ${findings.length - 40} more`);
process.exit(0);

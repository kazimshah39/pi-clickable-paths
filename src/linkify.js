import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';
import { decodeString } from 'micromark-util-decode-string';
import { createResolver } from './paths.js';

const markdownOptions = { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] };
const excluded = new Set(['code', 'html', 'image', 'imageReference', 'definition', 'linkReference']);
const proseCandidate = /(?:^|[\s([{=,;])(?:(?<quote>["'“‘])(?<quoted>[^"'“”‘’\n]+)["'”’]|(?<word>[\p{L}\p{N}._~+@%/][\p{L}\p{N}._~+@%/:#?-]*))/gu;
const likelyMarkup = /[\[`.~/:]/;
const simpleProse = /[.~/:]/;
const endsSentence = /[.,;:!?]+$/;
const href = (url) => `<${url.replace(/[|<>]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}>`;

// Edit only the link destination; labels, quotes and Markdown titles stay intact.
function destination(source, node) {
  const { start, end } = node.position;
  const raw = source.slice(start.offset, end.offset);
  let from;
  if (node.type === 'definition') {
    const match = /^\[(?:[^\\\]]|\\.)+\]:\s*/.exec(raw);
    if (!match) return null;
    from = match[0].length;
  } else {
    const labelEnd = (node.children.at(-1)?.position.end.offset ?? start.offset + 1) - start.offset;
    const opening = /^\s*\]\(\s*/.exec(raw.slice(labelEnd));
    if (!opening) return null;
    from = labelEnd + opening[0].length;
  }
  const angle = raw[from] === '<';
  const valueStart = angle ? from + 1 : from;
  let i = valueStart;
  let depth = 0;
  for (; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\') { i++; continue; }
    if (angle) {
      if (ch === '>') break;
    } else {
      if (/\s/.test(ch) || (ch === ')' && depth === 0)) break;
      if (ch === '(') depth++;
      if (ch === ')') depth--;
    }
  }
  if ((angle && raw[i] !== '>') || !node.url || decodeString(raw.slice(valueStart, i)) !== node.url) return null;
  return [start.offset + from, start.offset + i + (angle ? 1 : 0)];
}

export function linkify(source, options) {
  // Rendering can repeat for resize/redraw. Bound parser and disk work per block.
  if (!source || source.length > 100_000 || !likelyMarkup.test(source) || source.includes('\x1b')) return source;
  const tree = fromMarkdown(source, markdownOptions);
  const resolve = createResolver(options);
  const edits = [];
  const definitionRefs = new Set();
  const imageRefs = new Set();
  const definitions = [];
  const add = (start, end, value) => edits.push({ start, end, value });
  const makeLink = (start, end, label, url) => add(start, end, `[${label}](${href(url)})`);

  function rewriteDestination(node) {
    const range = destination(source, node);
    if (!range) return;
    const url = resolve(node.url, 'markdown');
    if (url && url !== node.url) add(...range, href(url));
  }

  function walk(node) {
    const { start, end } = node.position ?? {};
    if (node.type === 'link') {
      // File autolinks have no Markdown destination to edit. Normalize them too.
      const raw = source.slice(start.offset, end.offset);
      if (/^<file:\/\//i.test(raw)) {
        const url = resolve(node.url, 'markdown');
        if (url && url !== node.url) makeLink(start.offset, end.offset, node.url, url);
      } else rewriteDestination(node);
      return;
    }
    if (node.type === 'definition') definitions.push(node);
    if (node.type === 'linkReference') definitionRefs.add(node.identifier);
    if (node.type === 'imageReference') imageRefs.add(node.identifier);
    if (excluded.has(node.type)) return;

    if (node.type === 'inlineCode') {
      const raw = source.slice(start.offset, end.offset);
      if (raw.includes('\n') || /[\[\]]/.test(raw)) return;
      const url = resolve(node.value, 'code');
      if (url) makeLink(start.offset, end.offset, raw, url);
      return;
    }
    if (node.type === 'text') {
      const raw = source.slice(start.offset, end.offset);
      for (const match of raw.matchAll(proseCandidate)) {
        if (edits.length >= 96) break;
        const { word, quoted } = match.groups;
        const value = quoted ?? word.replace(endsSentence, '');
        if (!value || !simpleProse.test(value)) continue;
        const at = match.index + match[0].length - (quoted ?? word).length - (quoted ? 1 : 0);
        // Don't link a substring of an escaped token or one followed by more word characters.
        if (raw[at - 1] === '\\' || (!quoted && /[\p{L}\p{N}~/%&=+@\\]/u.test(raw[at + word.length] ?? ''))) continue;
        if (/[\[\]|\\]/.test(value)) continue;
        const url = resolve(value, 'prose');
        if (url) makeLink(start.offset + at, start.offset + at + value.length, value, url);
      }
      return;
    }
    for (const child of node.children ?? []) walk(child);
  }

  walk(tree);
  for (const node of definitions) {
    if (definitionRefs.has(node.identifier) && !imageRefs.has(node.identifier)) rewriteDestination(node);
  }
  for (const { start, end, value } of edits.sort((a, b) => b.start - a.start)) {
    source = source.slice(0, start) + value + source.slice(end);
  }
  return source;
}

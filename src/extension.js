import { existsSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { linkify } from './linkify.js';

const MAX_CACHE = 48;
const CACHE_MS = 2_000;

export default function clickablePaths(pi) {
  if (typeof pi.registerMarkdownTransformer !== 'function' || process.platform === 'win32') return;
  // A path on an SSH host or inside a container is not a link to the user's Mac.
  if (process.env.SSH_CONNECTION || process.env.SSH_CLIENT || process.env.SSH_TTY ||
      process.env.CODESPACES || existsSync('/.dockerenv') || existsSync('/run/.containerenv')) return;

  let cwd;
  let headerCwd;
  const cache = new Map();
  pi.on('session_start', (_event, ctx) => {
    cwd = ctx.cwd;
    const saved = ctx.sessionManager.getHeader()?.cwd;
    headerCwd = isAbsolute(saved ?? '') ? saved : undefined;
    cache.clear();
  });
  pi.on('agent_end', () => cache.clear());

  pi.registerMarkdownTransformer((markdown, context) => {
    if (!cwd || context.messageType !== 'assistant' || context.isStreaming || markdown.length > 100_000) return markdown;
    // Do not guess old relative links against the current project after a session is moved.
    const base = context.messageId ? headerCwd : cwd;
    const key = `${base ?? ''}\u0000${markdown}`;
    const now = Date.now();
    const cached = cache.get(key);
    if (cached && now - cached.at < CACHE_MS) return cached.text;
    const text = linkify(markdown, { cwd: base });
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
    cache.set(key, { at: now, text });
    return text;
  }, { messageTypes: ['assistant'] });
}

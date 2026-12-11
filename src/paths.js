import { statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const control = /[\x00-\x1f\x7f]/;
const scheme = /^[a-z][\w+.-]*:/i;
const portOrHost = /^(?:localhost|\d{1,3}(?:\.\d{1,3}){3}|www\.[^/]+)(?=[:/]|$)/i;
const position = /:([1-9]\d{0,8})(?::([1-9]\d{0,8})|-([1-9]\d{0,8}))?$/;
const fragmentPosition = /^L([1-9]\d{0,8})(?::([1-9]\d{0,8})|C([1-9]\d{0,8})|-L?([1-9]\d{0,8}))?$/i;
const specialName = /^(?:Makefile|Dockerfile|Brewfile|Gemfile|Justfile|LICENSE|README|\.env(?:\.[\w-]+)?|\.gitignore|\.editorconfig)$/i;
const fileName = /^(?=.*[\p{L}\p{N}])[\p{L}\p{N}._@+-]+\.[\p{L}][\p{L}\p{N}_-]{0,15}$/u;

function eligible(value, style) {
  if (style === 'markdown') return true;
  if (value.startsWith('file://') || /[\/]/.test(value)) return true;
  const name = value.replace(position, '').split('#', 1)[0];
  return specialName.test(name) || fileName.test(name) ||
    (style === 'code' && (position.test(value) || /\.[\p{L}][\p{L}\p{N}_-]{0,15}$/u.test(value)));
}

function decode(value) {
  if (/%2f|%5c/i.test(value)) return null;
  try { return decodeURIComponent(value); } catch { return null; }
}

function diskKind(path) {
  try {
    const stat = statSync(path);
    return stat.isFile() ? 'file' : stat.isDirectory() ? 'directory' : null;
  } catch { return null; }
}

export function createResolver({ cwd, home = homedir(), kind = diskKind, statBudget = 96 } = {}) {
  const visited = new Map();
  function lookup(raw) {
    if (!raw || raw.length > 4096 || control.test(raw) || raw.includes('\\') || raw.startsWith('//')) return null;
    if (raw !== '~' && raw.startsWith('~') && !raw.startsWith('~/')) return null;
    if (!isAbsolute(raw) && !raw.startsWith('~') && !isAbsolute(cwd ?? '')) return null;
    const path = raw === '~' || raw.startsWith('~/') ? resolve(home, '.' + raw.slice(1)) : resolve(cwd ?? '/', raw);
    if (!visited.has(path)) {
      if (visited.size >= statBudget) return null;
      visited.set(path, kind(path));
    }
    const type = visited.get(path);
    return type ? { path, type } : null;
  }

  function asLink(found, line, column) {
    if (!found) return null;
    const url = pathToFileURL(found.path).href;
    if (found.type === 'directory') return url.endsWith('/') ? url : url + '/';
    return line ? `${url}#L${line}${column ? `:${column}` : ''}` : url;
  }

  return function resolveReference(raw, style) {
    if (!raw || raw.length > 4096 || control.test(raw) || raw.includes('\\') || !eligible(raw, style)) return null;
    const url = /^file:\/\//i.test(raw);
    let path;
    let hash;
    const isUrlEncoded = url || style === 'markdown';
    if (url) {
      if (raw.split('#', 1)[0].includes('?') || /%2f|%5c/i.test(raw.split('#', 1)[0])) return null;
      try {
        const parsed = new URL(raw);
        if (parsed.hostname || !/^file:\/\/(?:localhost)?\//i.test(raw)) return null;
        fileURLToPath(parsed); // Reject malformed encoding and unsupported file URL forms.
        path = parsed.pathname;
        hash = parsed.hash.slice(1);
      } catch { return null; }
    } else {
      if (raw.startsWith('//') || raw.startsWith('#') || raw.startsWith('?') || portOrHost.test(raw)) return null;
      const offset = raw.indexOf('#');
      path = offset === -1 ? raw : raw.slice(0, offset);
      hash = offset === -1 ? '' : raw.slice(offset + 1);
      const base = path.replace(position, '');
      if (scheme.test(base) || base.includes('?')) return null;
      if (style !== 'markdown' && !scheme.test(raw)) {
        const literal = lookup(raw);
        if (literal) return asLink(literal);
      }
    }

    const fragment = fragmentPosition.exec(hash);
    let line = fragment?.[1];
    let column = fragment?.[2] ?? fragment?.[3];
    const exact = isUrlEncoded ? decode(path) : path;
    if (exact && !scheme.test(exact)) {
      const found = lookup(exact);
      if (found) return asLink(found, line, column);
    }
    const suffix = position.exec(path);
    if (!suffix) return null;
    const stem = path.slice(0, suffix.index);
    const found = lookup(isUrlEncoded ? decode(stem) : stem);
    line ??= suffix[1];
    if (!fragment) column = suffix[2];
    return asLink(found, line, column);
  };
}

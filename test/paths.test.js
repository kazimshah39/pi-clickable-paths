import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { linkify } from '../src/linkify.js';
import clickablePaths from '../src/extension.js';

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'pi-links-test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const dir of ['src', 'A folder', 'reports']) mkdirSync(join(cwd, dir));
  for (const path of ['src/app.ts', 'src/read me.ts', 'README.md', 'Makefile', 'hello#world.py', '100% notes.txt', 'a(b).md', 'reports/日本語.md']) {
    writeFileSync(join(cwd, path), 'fixture');
  }
  return { cwd, home: cwd, convert: (text) => linkify(text, { cwd, home: cwd }),
    url: (path) => pathToFileURL(join(cwd, path)).href };
}

test('file paths in backticks keep code styling and position', (t) => {
  const { convert, url } = fixture(t);
  assert.equal(convert('See `src/app.ts:42:7`.'), `See [\`src/app.ts:42:7\`](<${url('src/app.ts')}#L42:7>).`);
  assert.equal(convert('See `README.md:17-25`.'), `See [\`README.md:17-25\`](<${url('README.md')}#L17>).`);
  assert.equal(convert('Open `src/read me.ts`.'), `Open [\`src/read me.ts\`](<${url('src/read me.ts')}>).`);
  assert.equal(convert('Edit `Makefile`'), `Edit [\`Makefile\`](<${url('Makefile')}>)`);
});

test('plain prose paths, home paths, and quoted folders become links', (t) => {
  const { convert, url } = fixture(t);
  assert.equal(convert('See ~/src/app.ts, then src/app.ts:4.'), `See [~/src/app.ts](<${url('src/app.ts')}>), then [src/app.ts:4](<${url('src/app.ts')}#L4>).`);
  assert.equal(convert('Open "A folder/".'), `Open "[A folder/](<${url('A folder')}/>)".`);
  assert.equal(convert('See reports/日本語.md.'), `See [reports/日本語.md](<${url('reports/日本語.md')}>).`);
});

test('Markdown link labels, titles and reference style stay intact', (t) => {
  const { convert, url } = fixture(t);
  assert.equal(convert('[`app`](src/app.ts:42 "jump")'), `[\`app\`](<${url('src/app.ts')}#L42> "jump")`);
  assert.equal(convert('[read][r]\n\n[r]: ./README.md "title"'), `[read][r]\n\n[r]: <${url('README.md')}> "title"`);
  assert.equal(convert('[notes](<src/read me.ts#L8>)'), `[notes](<${url('src/read me.ts')}#L8>)`);
  assert.equal(convert('[folder](./reports/)'), `[folder](<${url('reports')}/>)`);
  assert.equal(convert('[build](Makefile)'), `[build](<${url('Makefile')}>)`);
  assert.equal(convert('[notes](a\\(b\\).md)'), `[notes](<${url('a(b).md')}>)`);
});

test('literal punctuation and existing file URLs are preserved correctly', (t) => {
  const { convert, url } = fixture(t);
  assert.equal(convert('Open `hello#world.py` or `100% notes.txt`.'),
    `Open [\`hello#world.py\`](<${url('hello#world.py')}>) or [\`100% notes.txt\`](<${url('100% notes.txt')}>).`);
  const file = url('src/app.ts');
  assert.equal(convert(`[open](${file}#L8:2)`), `[open](${file}#L8:2)`);
  assert.equal(convert(`[open](${file}:8:2)`), `[open](<${file}#L8:2>)`);
});

test('web links, missing paths, HTML, images, commands and fenced code stay untouched', (t) => {
  const { convert } = fixture(t);
  const markup = ['[web](https://example.com/src/app.ts)', '<file://remote/README.md>',
    'Try `cat src/app.ts` or `src/missing.ts`.', '![x](README.md)',
    '![logo][r] and [read][r]\n\n[r]: ./README.md',
    '```text\nsrc/app.ts\n```', '    src/app.ts', '<div>src/app.ts</div>',
    '`localhost:8080/src/app.ts` and http://example.com/src/app.ts'].join('\n\n');
  assert.equal(convert(markup), markup);
});

test('uses the saved cwd for reopened replies, and does not touch user text or streaming output', (t) => {
  const { cwd, url } = fixture(t);
  let sessionStart;
  let transform;
  let options;
  clickablePaths({ on: (event, handler) => { if (event === 'session_start') sessionStart = handler; },
    registerMarkdownTransformer: (fn, opts) => { transform = fn; options = opts; } });
  assert.deepEqual(options.messageTypes, ['assistant']);
  sessionStart({}, { cwd: '/somewhere-else', sessionManager: { getHeader: () => ({ cwd }) } });
  const input = 'See `src/app.ts:5`';
  assert.equal(transform(input, { messageType: 'assistant', isStreaming: true }), input);
  assert.equal(transform(input, { messageType: 'user', messageId: 'old' }), input);
  assert.equal(transform(input, { messageType: 'assistant' }), input);
  assert.equal(transform(input, { messageType: 'assistant', messageId: 'old' }), `See [\`src/app.ts:5\`](<${url('src/app.ts')}#L5>)`);
});

test('bounds repeated and ambiguous disk lookups while rendering', () => {
  let calls = 0;
  const input = 'src/missing.ts src/missing.ts src/other.ts';
  const result = linkify(input, { cwd: '/qa', statBudget: 1, kind: () => { calls++; return null; } });
  assert.equal(result, input);
  assert.equal(calls, 1);
});

/**
 * Checks that what the docs name exists, so that a session that follows them does not search for something gone.
 * CLAUDE.md, docs/dev/*.md: backticked paths and file names, links, backticked code names, decision numbers (D101).
 * Docstrings of the code: paths, backticked code names, decision numbers.
 * Records of what was removed keep their old names: a decision that is not in force, a rejected alternative, and a line with
 * "제거됨". Exits 1 and lists the problems on failure.
 * Run: yarn check:docs
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const decisionsFile = 'docs/dev/decisions.md';

/** Names and files of other programs and services, and example values. The names of the DOM, React, Electron and Node come from their types. */
const outsideNames = new Set([
  'CreateDesktop', 'ERR_CONNECTION_REFUSED', 'GetCommitHash', 'GetWindowTextA', 'WM_APPCOMMAND', 'chromeMediaSource', 'customExportConditions',
  'getDOMCounters', 'CellEditor', 'OnInputEventPreDispatch', 'UnrecognizedMarkdownConstructError', 'resetPaths',
  'suppressHtmlProcessing', 'usr_8f2k', 'isDraft', 'isLatest', 'isPrerelease', 'releaseInfo', 'MsiTarget.js', 'element.js', 'latest-mac.yml',
  'latest.yml', 'package-lock.json', 'windowControlsOverlay',
]);
/** Files the build makes, besides everything in build/. */
const builtFiles = new Set(['appIcons.svg', 'wgtIcons.svg']);
const typeFiles = [
  'typescript/lib/lib.dom.d.ts', 'electron/electron.d.ts', '@types/react/index.d.ts', '@types/react-dom/index.d.ts',
  '@types/react-dom/client.d.ts', 'typescript/lib/typescript.d.ts', '@xterm/xterm/typings/xterm.d.ts',
];

const wordRe = /[A-Za-z_$][\w$]*/g;
const decisionRe = /(?<![\w#-])D\d{1,3}(?![\w-])/g;
const fileNameRe = /^[\w.@-]+\.(ts|tsx|js|mjs|cjs|json|scss|css|md|yml|yaml|ejs|svg|png|ico|html|cmd|sh)$/i;
const removedRe = /제거됨/;

const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
/** With the new files that are not staged yet, so a doc written just now is checked too. */
const tracked = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split('\0').filter(f => f && fs.existsSync(path.join(root, f)));
const folders = new Set(tracked.flatMap(f => f.split('/').slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join('/'))));
const topFolders = new Set([...folders].filter(f => !f.includes('/')));
const known = [...tracked, ...folders];
const knownSet = new Set(known);

const codeFiles = tracked.filter(f => /\.(tsx?|js|mjs|json|scss|css|yml|ejs|html)$/.test(f) && f !== 'scripts/check-docs.js');
/** Without docstrings: a name that only a docstring still knows is gone. */
const codeText = codeFiles.map(f => read(f).replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, '')).join('\n');
const codeWords = new Set(codeText.match(wordRe));
const outsideWords = new Set(typeFiles.flatMap(f => read(`node_modules/${f}`).match(wordRe)));
const decisions = new Set([...read(decisionsFile).matchAll(/^#### (D\d+)\. /gm)].map(m => m[1]));

const problems = [];

/** What is wrong with a path or a file name, or null. `a/b` counts only when it can only be a path of this repository. */
function pathProblem(span) {
  const p = span.replace(/\/$/, '');
  const name = p.split('/').pop();
  const fromRoot = p.includes('/') && topFolders.has(p.split('/')[0]);
  if (p.startsWith('build/') || (!fromRoot && !fileNameRe.test(name))) {
    return null;
  }
  const exists = fromRoot
    ? knownSet.has(p)
    : known.some(k => k.endsWith(`/${p}`)) || knownSet.has(p) || builtFiles.has(name) || outsideNames.has(name) || (!p.includes('/') && codeText.includes(name));
  return exists ? null : `path does not exist: ${span}`;
}

/** Code names of a span: `a.b()` gives a and b. Only names with an inner capital or an underscore: others may be plain values. */
function namesIn(span) {
  const parts = span.replace(/\(.*\)$/, '').split('.');
  return parts.every(p => /^[A-Za-z_$][\w$]*$/.test(p)) ? parts.filter(p => /[a-z][A-Z]|[A-Z][a-z]+[A-Z]|_/.test(p)) : [];
}

const isUnknownName = name => !codeWords.has(name) && !outsideWords.has(name) && !outsideNames.has(name);

/** The lines of a doc to check, each with the line number and whether it is a record. */
function linesOf(file) {
  const lines = read(file).split('\n').map((text, i) => ({ text, line: i + 1 }));
  const entries = [];
  for (const l of lines) {
    if (/^#{2,4} /.test(l.text) || !entries.length) {
      entries.push([]);
    }
    entries[entries.length - 1].push(l);
  }
  return entries.flatMap(entry => {
    const isRecord = entry.some(l => /^- 상태: (폐기|대체됨|제거됨)/.test(l.text));
    return entry.map(l => ({ ...l, isRecord: isRecord || removedRe.test(l.text) || /^- 버린 대안/.test(l.text) }));
  });
}

function checkDoc(file) {
  const report = (line, text) => problems.push(`${file}:${line}: ${text}`);
  for (const { text, line, isRecord } of linesOf(file)) {
    for (const [id] of text.matchAll(decisionRe)) {
      if (!decisions.has(id)) {
        report(line, `no such decision: ${id}`);
      }
    }
    for (const [, target] of text.matchAll(/\]\(([^)#:\s]+)(?:#[^)]*)?\)/g)) {
      if (!fs.existsSync(path.join(root, path.dirname(file), target))) {
        report(line, `link target does not exist: ${target}`);
      }
    }
    if (isRecord) {
      continue;
    }
    for (const [, span] of text.matchAll(/`([^`]+)`/g)) {
      if (/^[\w.@-]+(\/[\w.@-]+)*\/?$/.test(span) && (span.includes('/') || fileNameRe.test(span))) {
        const problem = pathProblem(span);
        if (problem) {
          report(line, problem);
        }
        continue;
      }
      for (const name of namesIn(span)) {
        if (isUnknownName(name)) {
          report(line, `name not found in the code: ${name}`);
        }
      }
    }
  }
}

function checkDocstrings(file) {
  const text = read(file);
  for (const block of text.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
    const at = index => `${file}:${text.slice(0, block.index + index).split('\n').length}`;
    for (const m of block[0].matchAll(decisionRe)) {
      if (!decisions.has(m[0])) {
        problems.push(`${at(m.index)}: no such decision: ${m[0]}`);
      }
    }
    for (const m of block[0].matchAll(/(?<![\w/.@<-])(?:src|tests|docs|scripts)\/[\w./@-]*\w/g)) {
      if (!knownSet.has(m[0])) {
        problems.push(`${at(m.index)}: path does not exist: ${m[0]}`);
      }
    }
    for (const m of block[0].matchAll(/`([^`\n]+)`/g)) {
      namesIn(m[1]).filter(isUnknownName).forEach(name => problems.push(`${at(m.index)}: name not found in the code: ${name}`));
    }
  }
}

const docs = ['CLAUDE.md', ...tracked.filter(f => /^docs\/dev\/[^/]+\.md$/.test(f))];
const sources = tracked.filter(f => /\.(tsx?|js|mjs|scss)$/.test(f) && !f.startsWith('vendor/') && f !== 'scripts/check-docs.js');
docs.forEach(checkDoc);
sources.forEach(checkDocstrings);

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} problem(s).`);
  process.exit(1);
}
console.log(`Docs OK. Docs: ${docs.length}, source files: ${sources.length}, decisions: ${decisions.size}.`);

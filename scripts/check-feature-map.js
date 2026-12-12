/**
 * Checks docs/기능 지도.md against the code, both ways.
 * Forward: every module under src has a `### \`path\`` section, and every top-level function and class of the module
 * is named in that section. Reverse: every section path exists, and every backticked identifier in a section exists
 * in that section's file (outside a module section: somewhere under src). Exits 1 and lists the problems on failure.
 * Run: yarn check:feature-map
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const mapPath = path.join(root, 'docs', '기능 지도.md');
const identifierRe = /^[A-Za-z_$][\w$]*$/;

/** Files tracked by git under the given pathspecs, with forward slashes. */
function gitFiles(...specs) {
  return execFileSync('git', ['ls-files', ...specs], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
}

/** Names of the top-level function declarations, classes and function-valued consts of a module. */
function topLevelSymbols(file, text) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const names = [];
  for (const st of sf.statements) {
    if ((ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st)) && st.name) {
      names.push(st.name.text);
    }
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        const init = d.initializer;
        if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) && ts.isIdentifier(d.name)) {
          names.push(d.name.text);
        }
      }
    }
  }
  return names;
}

/** Every word-like token of a text, for the reverse check. */
function wordsOf(text) {
  return new Set(text.match(/[A-Za-z_$][\w$]*/g) || []);
}

/** The identifiers a backticked span names: `a.b()` gives a and b. Other spans (paths, values) give none. */
function identifiersIn(span) {
  const parts = span.replace(/\(\)$/, '').split('.');
  return parts.every(p => identifierRe.test(p)) ? parts : [];
}

const fileExtensionRe = /\.(ts|tsx|js|mjs|cjs|json|scss|css|md|yml|yaml|ejs|svg|png|ico|html|cmd|sh)$/i;

function looksLikePath(span) {
  return /^[\w.@-]+(\/[\w.@ -]+)+$/.test(span) && /\.[a-z]+$/i.test(span);
}

/** A bare file name such as `widget.tsx`: no folder, a known extension. */
function looksLikeFileName(span) {
  return /^[\w.@-]+$/.test(span) && fileExtensionRe.test(span);
}

/** Splits the map into sections: `### \`path\`` starts a module section, `## ` starts a feature intro. */
function parseMap(text) {
  const sections = [];
  let current = { path: null, line: 1, spans: [] };
  sections.push(current);
  text.split('\n').forEach((line, i) => {
    const moduleHeading = /^### `([^`]+)`\s*$/.exec(line);
    if (moduleHeading) {
      current = { path: moduleHeading[1], line: i + 1, spans: [] };
      sections.push(current);
      return;
    }
    if (/^## /.test(line)) {
      current = { path: null, line: i + 1, spans: [] };
      sections.push(current);
    }
    for (const m of line.matchAll(/`([^`\n]+)`/g)) {
      current.spans.push({ span: m[1], line: i + 1 });
    }
  });
  return sections;
}

function main() {
  if (!fs.existsSync(mapPath)) {
    console.error(`Missing ${mapPath}`);
    process.exit(1);
  }
  const problems = [];
  const sections = parseMap(fs.readFileSync(mapPath, 'utf8'));
  const tracked = new Set(gitFiles());
  const modules = gitFiles('src/*.ts', 'src/*.tsx');
  const textCache = new Map();
  const read = file => {
    if (!textCache.has(file)) {
      textCache.set(file, fs.readFileSync(path.join(root, file), 'utf8'));
    }
    return textCache.get(file);
  };
  const srcWords = new Set();
  for (const m of modules) {
    for (const w of wordsOf(read(m))) {
      srcWords.add(w);
    }
  }

  const sectionsByPath = new Map();
  for (const s of sections.filter(x => x.path)) {
    if (!tracked.has(s.path)) {
      problems.push(`line ${s.line}: section path does not exist: ${s.path}`);
      continue;
    }
    if (sectionsByPath.has(s.path)) {
      problems.push(`line ${s.line}: duplicate section for ${s.path} (first at line ${sectionsByPath.get(s.path).line})`);
      continue;
    }
    sectionsByPath.set(s.path, s);
  }

  let symbolCount = 0;
  for (const m of modules) {
    const s = sectionsByPath.get(m);
    if (!s) {
      problems.push(`module missing from the map: ${m}`);
      continue;
    }
    const named = new Set(s.spans.map(x => x.span.replace(/\(\)$/, '')));
    for (const sym of topLevelSymbols(m, read(m))) {
      symbolCount++;
      if (!named.has(sym)) {
        problems.push(`line ${s.line}: ${m}: symbol missing from its section: ${sym}`);
      }
    }
  }

  for (const s of sections) {
    const words = s.path && tracked.has(s.path) ? wordsOf(read(s.path)) : srcWords;
    for (const { span, line } of s.spans) {
      if (looksLikePath(span)) {
        if (!tracked.has(span) && !fs.existsSync(path.join(root, span))) {
          problems.push(`line ${line}: path does not exist: ${span}`);
        }
        continue;
      }
      if (looksLikeFileName(span)) {
        if (![...tracked].some(t => t === span || t.endsWith(`/${span}`))) {
          problems.push(`line ${line}: file does not exist: ${span}`);
        }
        continue;
      }
      for (const id of identifiersIn(span)) {
        if (!words.has(id)) {
          problems.push(`line ${line}: name not found in ${s.path || 'src'}: ${id}`);
        }
      }
    }
  }

  if (problems.length) {
    console.error(problems.join('\n'));
    console.error(`\n${problems.length} problem(s). Modules: ${modules.length}, symbols: ${symbolCount}.`);
    process.exit(1);
  }
  console.log(`Feature map OK. Modules: ${modules.length}, symbols: ${symbolCount}.`);
}

main();

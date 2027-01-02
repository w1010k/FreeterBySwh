/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { scenarios, accuracyTasks, questionSet, reproductions } = require('./scenarios');

const repoDir = path.join(__dirname, '..', '..');
const appFile = path.join(__dirname, 'lib', 'app.js');
const buildFile = path.join(repoDir, 'build', 'main.js');
/** Which build the runner made, by its time: `yarn dev` writes to the same folder, and a `yarn prod` that failed may leave a part. */
const buildNote = path.join(repoDir, 'node_modules', '.cache', 'app-tests-build');
const builtFrom = ['src', 'vendor', 'package.json', 'yarn.lock', ...fs.readdirSync(repoDir).filter(name => /^webpack\..*\.js$/.test(name))];
const dirPrefix = 'acedeck-app-test-';
const startTimeoutSec = 60;

const usage = `yarn test:app [part of a name ...] [--repeat=N] [--jobs=N] [--list] [--verbose]
yarn test:app:accuracy [the same]  ... with the real Claude Code of this computer, which costs money
yarn test:app --solutions           the accuracy tasks done by their own solutions: checks the pages and the grading
yarn test:app --questions           the 599 questions for the gate: takes long
yarn test:app --reproductions       known defects that are not fixed yet: these fail
yarn test:app --load=8              the typing tests on two processors that N threads keep busy: for a change of the focus code

Runs the built app with a stand-in for Claude Code. Builds it first unless the last build here is of the same source.
APP_TEST_BUILD=<folder> runs another build, for a comparison. --questions --verbose prints each verdict.`;

function parseArgs(argv) {
  const switches = ['list', 'verbose', 'accuracy', 'solutions', 'questions', 'reproductions'];
  const options = { names: [], repeat: 1, jobs: 2, load: 0 };
  for (const arg of argv) {
    const [, name, value] = /^--(\w+)(?:=(\d+))?$/.exec(arg) ?? [];
    if (['repeat', 'jobs', 'load'].includes(name) && Number(value) > 0) {
      options[name] = Number(value);
    } else if (switches.includes(name) && value === undefined) {
      options[name] = true;
    } else if (!arg.startsWith('-')) {
      options.names.push(arg);
    } else {
      console.log(usage);
      process.exit(arg === '--help' ? 0 : 2);
    }
  }
  return options;
}

function newestChange(file) {
  const stat = fs.statSync(file);
  return stat.isDirectory()
    ? Math.max(0, ...fs.readdirSync(file).map(name => newestChange(path.join(file, name))))
    : stat.mtimeMs;
}

/** A build older than the source would pass for code that is no longer there. Only a build of its own counts. */
function buildWhenOld() {
  if (process.env.APP_TEST_BUILD) {
    return;
  }
  const builtAt = () => (fs.existsSync(buildFile) ? fs.statSync(buildFile).mtimeMs : 0);
  const isOwn = fs.existsSync(buildNote) && fs.readFileSync(buildNote, 'utf8') === String(builtAt());
  if (isOwn && builtFrom.every(name => newestChange(path.join(repoDir, name)) < builtAt())) {
    return;
  }
  console.log('Building (yarn prod)');
  const { status } = spawnSync('yarn run prod', { cwd: repoDir, stdio: ['ignore', 'ignore', 'inherit'], shell: true });
  if (status !== 0) {
    throw new Error('yarn prod failed');
  }
  fs.mkdirSync(path.dirname(buildNote), { recursive: true });
  fs.writeFileSync(buildNote, String(builtAt()));
}

const isRunning = pid => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

const remove = dir => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });

/** Removes what an earlier run left because it was killed. The name of a folder says which process made it. */
function removeLeftovers() {
  for (const name of fs.readdirSync(os.tmpdir()).filter(found => found.startsWith(dirPrefix))) {
    const pid = Number(name.slice(dirPrefix.length).split('-')[0]);
    if (pid > 0 && !isRunning(pid)) {
      remove(path.join(os.tmpdir(), name));
    }
  }
}

const isFree = port => new Promise(resolve => {
  const server = net.createServer();
  server.once('error', () => resolve(false));
  server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
});
/** Chromium opens no page on some low ports (6665, 10080), and the system may give out one of those. */
async function freePort() {
  for (;;) {
    const port = 20_000 + Math.floor(Math.random() * 29_000);
    if (await isFree(port)) {
      return port;
    }
  }
}

/**
 * The command that shows the windows of the app where the user is not working. On Windows it is another desktop: the keys
 * and the focus of the user never meet the test.
 */
function awayFromTheUser(electron, args, logFile, limitSec, processors) {
  if (process.platform === 'win32') {
    return ['powershell', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'lib', 'separateDesktop.ps1'),
      '-Program', electron, '-Arguments', args.join('|'), '-Log', logFile, '-Seconds', String(limitSec), '-Processors', processors
    ]];
  }
  if (process.platform === 'linux') {
    return ['timeout', ['-k', '5', String(limitSec), 'xvfb-run', '-a', electron, '--no-sandbox', ...args]];
  }
  throw new Error('The app tests run on Windows and Linux only');
}

const running = new Set();
function killTree(child) {
  if (process.platform === 'win32') {
    child.kill();
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      child.kill('SIGKILL');
    }
  }
}

/** `bin` comes first on the PATH and has an empty `claude`, so a real one is never found by accident. */
function appEnv(dir, port, { isRealClaude, load }) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(ELECTRON_|NODE_OPTIONS)/.test(name)));
  const pathName = Object.keys(env).find(name => name.toUpperCase() === 'PATH') ?? 'PATH';
  const temp = path.join(dir, 'temp');
  return {
    ...env, ...(isRealClaude ? { APP_TEST_REAL_CLAUDE: '1' } : { [pathName]: `${path.join(dir, 'bin')}${path.delimiter}${env[pathName]}` }),
    TEMP: temp, TMP: temp, TMPDIR: temp, TZ: 'Asia/Seoul', NODE_ENV: 'production', APP_TEST_DIR: dir, APP_TEST_PORT: String(port), APP_TEST_LOAD: String(load)
  };
}

/** The last two processors, as a mask: a loaded test keeps them busy and leaves the others alone. Zero: all of them. */
const lastTwoProcessors = () => String(3n << BigInt(Math.max(0, os.cpus().length - 2)));

async function runOnce(name, { limit, after, again }, { isRealClaude, load }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${dirPrefix}${process.pid}-`));
  const startedAt = Date.now();
  const isWindows = process.platform === 'win32';
  /** Runs the app once, in this folder, and gives what it logged. `round` 2 starts it on what the first left. */
  const launch = async round => {
    const logFile = path.join(dir, `log${round}.txt`);
    const [command, args] = awayFromTheUser(require('electron'), [appFile], logFile, limit + startTimeoutSec, load ? lastTwoProcessors() : '0');
    const log = isWindows ? 'pipe' : fs.openSync(logFile, 'w');
    const env = { ...appEnv(dir, await freePort(), { isRealClaude, load }), APP_TEST_NAME: name, APP_TEST_ROUND: String(round) };
    const said = [];
    await new Promise((resolve, reject) => {
      const child = spawn(command, args, { cwd: repoDir, env, windowsHide: true, detached: !isWindows, stdio: ['ignore', log, log] });
      running.add(child);
      child.stdout?.on('data', data => said.push(data));
      child.stderr?.on('data', data => said.push(data));
      child.on('error', reject);
      child.on('close', () => {
        running.delete(child);
        resolve();
      });
    });
    const lines = (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '').split(/\r?\n/);
    return lines.includes('END')
      ? lines
      : [...lines, `FAIL | the app ended before the test did | ${Buffer.concat(said).toString().trim()} ${lines.slice(-4).join(' / ').slice(0, 600)}`];
  };
  try {
    for (const sub of ['appData', 'bin', 'temp']) {
      fs.mkdirSync(path.join(dir, sub));
    }
    fs.writeFileSync(path.join(dir, 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude'), '');
    const lines = await launch(1);
    const check = (what, isOk, detail = '') => lines.push(`${isOk ? 'ok' : 'FAIL'} | ${what} | ${String(detail).slice(0, 500)}`);
    if (lines.includes('END') && after) {
      const look = async () => after({
        dir, dataDir: path.join(dir, 'appData', 'freeter-swh-dev', 'freeter-data'), tempDir: path.join(dir, 'temp'), claudeLog: path.join(dir, 'claude.log'), lines, check
      });
      await look().catch(error => check('what the app left can be read', false, error.stack));
    }
    if (lines.includes('END') && again) {
      lines.push(...await launch(2));
    }
    const text = lines.join('\n');
    const failures = lines.filter(line => line.startsWith('FAIL | '));
    const passed = lines.filter(line => line.startsWith('ok | ')).length;
    if (passed + failures.length === 0) {
      failures.push('FAIL | nothing was checked');
    }
    return { name, passed, failures, notes: lines.filter(line => line.startsWith('note | ')), text, seconds: Math.round((Date.now() - startedAt) / 1000) };
  } finally {
    remove(dir);
  }
}

async function main() {
  const { names, repeat, jobs, load, list, verbose, accuracy, solutions, questions, reproductions: known } = parseArgs(process.argv.slice(2));
  const all = accuracy || solutions ? accuracyTasks : questions ? questionSet : known ? reproductions : scenarios;
  const chosen = Object.keys(all)
    .filter(name => names.length === 0 || names.some(part => name.includes(part)))
    .filter(name => !load || all[name].takesLoad)
    .filter(name => list || (all[name].platform ?? process.platform) === process.platform);
  if (list) {
    chosen.forEach(name => console.log(`${name.padEnd(24)} ${all[name].keeps}`));
    return;
  }
  if (chosen.length === 0) {
    throw new Error('No test has that name. See --list');
  }
  buildWhenOld();
  removeLeftovers();

  const queue = Array.from({ length: repeat }, () => chosen).flat();
  const results = [];
  const lane = async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      const result = await runOnce(name, all[name], { isRealClaude: !!accuracy, load });
      results.push(result);
      console.log(`${result.failures.length ? 'FAILED' : 'passed'}  ${name.padEnd(24)} ${String(result.passed).padStart(3)} checks  ${result.seconds}s`);
      (verbose ? result.text.split(/\r?\n/) : [...result.failures, ...result.notes]).forEach(line => line && console.log(`        ${line}`));
    }
  };
  await Promise.all(Array.from({ length: load ? 1 : jobs }, lane));

  const failed = results.filter(({ failures }) => failures.length);
  if (repeat > 1) {
    console.log(`\n${'test'.padEnd(24)} failed runs`);
    chosen.forEach(name => console.log(`${name.padEnd(24)} ${failed.filter(result => result.name === name).length}/${repeat}`));
  }
  console.log(`\n${results.length - failed.length} of ${results.length} runs passed`);
  process.exitCode = failed.length ? 1 : 0;
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    running.forEach(killTree);
    spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 1000)']);
    fs.readdirSync(os.tmpdir()).filter(name => name.startsWith(`${dirPrefix}${process.pid}-`)).forEach(name => remove(path.join(os.tmpdir(), name)));
    process.exit(130);
  });
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 2;
});

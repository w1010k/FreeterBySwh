/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AiAgent, AiAgentOptions, AiAgentProvider, AiTool, AiTurnResult } from '@/application/interfaces/aiAgent';
import { ChildProcessWithoutNullStreams, execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline';

const checkTimeoutMs = 20_000;
const maxErrorText = 2000;
const serverName = 'page';

interface Places {
  platform: NodeJS.Platform;
  env: NodeJS.ProcessEnv;
  homeDir: string;
  exists?: (path: string) => boolean;
}

/**
 * The Claude Code program: on the PATH, in the folder of its own installer, or in the npm package behind `claude.cmd`.
 * The `claude.cmd` of npm does not run without a shell, so the program in its package is used.
 */
export function findClaude({ platform, env, homeDir, exists = existsSync }: Places): string | null {
  const isWindows = platform === 'win32';
  const file = isWindows ? 'claude.exe' : 'claude';
  const pathVariable = Object.keys(env).find(name => name.toUpperCase() === 'PATH') ?? 'PATH';
  const dirs = [...(env[pathVariable] ?? '').split(isWindows ? ';' : delimiter).filter(Boolean), join(homeDir, '.local', 'bin')];
  const candidates = dirs.flatMap(dir => [
    join(dir, file), ...(isWindows ? [join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'bin', file)] : [])
  ]);
  return candidates.find(exists) ?? null;
}

/**
 * What Claude Code leaves in the environment of the programs it starts. The user's own settings
 * (`CLAUDE_CODE_USE_BEDROCK`) stay. With these it takes itself for one that runs inside another.
 */
const marks = /^(CLAUDECODE|CLAUDE_(PID|EFFORT)|CLAUDE_AGENT_SDK_VERSION|AI_AGENT|CLAUDE_CODE_(ENTRYPOINT|EXECPATH|SSE_PORT|TASK_LIST_ID|ENABLE_CFC|(SESSION|CHILD|MESSAGING|STARTER|STARTUP)_\w+))$/;

/** The environment of the user without the marks of a Claude Code that this app may have been started from. */
function cleanEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !marks.test(name)));
}

type Json = Record<string, unknown>;
interface RpcMessage { id?: number | string; method: string; params?: Json }

/** Answers what Claude Code asks our tools, in the MCP protocol. It comes over the standard streams: no port is opened. */
async function answerRpc(tools: readonly AiTool[], { method, params = {} }: RpcMessage): Promise<object> {
  switch (method) {
    case 'initialize':
      return { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: serverName, version: '1' } };
    case 'tools/list':
      return { tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) };
    case 'tools/call': {
      const tool = tools.find(({ name }) => name === params.name);
      if (!tool) {
        return { content: [{ type: 'text', text: 'There is no such tool' }], isError: true };
      }
      const { text, isError, images } = await tool.run((params.arguments ?? {}) as Json);
      return { content: [{ type: 'text', text }, ...images.map(data => ({ type: 'image', data, mimeType: 'image/png' }))], isError };
    }
    default:
      return {};
  }
}

/**
 * Turns off the built-in tools and the settings, MCP servers and slash commands of the user, so there is only our tool.
 * Names no model, so it is the one the user has set.
 */
const args = (system: string) => [
  '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
  '--tools', '', '--setting-sources', '', '--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: { [serverName]: { type: 'sdk', name: serverName } } }),
  '--allowedTools', `mcp__${serverName}`, '--permission-prompts', 'none', '--no-session-persistence', '--disable-slash-commands', '--system-prompt', system
];

function startAgent(program: ChildProcessWithoutNullStreams, { tools, onText }: AiAgentOptions): AiAgent {
  let finish: ((result: AiTurnResult) => void) | null = null;
  let isRunning = true;
  let isInterrupted = false;
  let errorText = '';
  let lastRequest = 0;
  const send = (message: object) => {
    if (isRunning && program.stdin.writable) {
      program.stdin.write(JSON.stringify(message) + '\n');
    }
  };
  const control = (request: object) => send({ type: 'control_request', request_id: `acedeck-${++lastRequest}`, request });
  const end = (result: AiTurnResult) => {
    const done = finish;
    finish = null;
    done?.(isInterrupted ? { stopped: true } : result);
    isInterrupted = false;
  };

  const onMessage = async (message: Json): Promise<void> => {
    if (message.type === 'control_request') {
      const { subtype, message: rpc } = message.request as { subtype: string; message?: RpcMessage };
      if (subtype === 'mcp_message' && rpc) {
        const result = await answerRpc(tools, rpc);
        const answer = { jsonrpc: '2.0', id: rpc.id ?? 0, result: rpc.id === undefined ? {} : result };
        send({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response: { mcp_response: answer } } });
      }
    } else if (message.type === 'assistant') {
      const { content = [] } = message.message as { content?: { type: string; text?: string }[] };
      content.filter(({ type, text }) => type === 'text' && text?.trim()).forEach(({ text = '' }) => onText(text));
    } else if (message.type === 'result') {
      end(message.is_error ? { error: String(message.result ?? message.subtype ?? 'Claude Code reported an error') } : {});
    }
  };

  createInterface({ input: program.stdout }).on('line', line => {
    let message: Json;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    onMessage(message).catch(() => undefined);
  });
  program.stderr.on('data', (data: Buffer) => { errorText = (errorText + data.toString('utf8')).slice(-maxErrorText); });
  program.stdin.on('error', () => undefined);
  const onEnd = (why: string) => {
    isRunning = false;
    end({ error: why });
  };
  program.on('error', error => onEnd(error.message));
  program.on('exit', code => onEnd(errorText.trim() || `Claude Code ended (${code ?? 'stopped'})`));
  control({ subtype: 'initialize', sdkMcpServers: [serverName] });

  return {
    prompt: text => new Promise(resolve => {
      if (!isRunning) {
        resolve({ error: errorText.trim() || 'Claude Code is not running' });
        return;
      }
      finish = resolve;
      send({ type: 'user', message: { role: 'user', content: text } });
    }),
    interrupt: () => {
      if (finish) {
        isInterrupted = true;
        control({ subtype: 'interrupt' });
      }
    },
    close: () => {
      isRunning = false;
      program.stdin.end();
      program.kill();
    },
    isRunning: () => isRunning
  };
}

interface Deps extends Places {
  /** An empty folder to run it in, so no project instructions are found. */
  workDir: string;
}

/**
 * Runs the Claude Code that the user has installed and signed in to, unchanged, with our tools only. The app never sees a
 * password or a token: Claude Code keeps its own.
 */
export function createClaudeCode({ workDir, ...places }: Deps): AiAgentProvider {
  const env = cleanEnv(places.env);
  const find = () => findClaude(places);
  return {
    /** A sign-in that cannot be read counts as signed in: the conversation then shows the real error. */
    check: async () => {
      const program = find();
      if (!program) {
        return 'notInstalled';
      }
      const isLoggedIn = await new Promise<boolean>(resolve => {
        execFile(program, ['auth', 'status', '--json'], { env, timeout: checkTimeoutMs, windowsHide: true }, (_error, output) => {
          try {
            resolve(JSON.parse(output).loggedIn !== false);
          } catch {
            resolve(true);
          }
        });
      });
      return isLoggedIn ? null : 'notLoggedIn';
    },
    start: async options => {
      const program = find();
      if (!program) {
        throw new Error('Claude Code is not installed');
      }
      await mkdir(workDir, { recursive: true });
      return startAgent(spawn(program, args(options.system), { cwd: workDir, env, windowsHide: true }), options);
    }
  };
}

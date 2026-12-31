/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AiTool } from '@/application/interfaces/aiAgent';
import { createClaudeCode, findClaude } from '@/infra/webpageAi/claudeCode';
import { execFile, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';

jest.mock('node:child_process');
jest.mock('node:fs/promises', () => ({ mkdir: jest.fn(async () => undefined) }));

const homeDir = join('home', 'me');
const installed = join(homeDir, '.local', 'bin', 'claude');
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

describe('findClaude()', () => {
  const find = (existing: string, platform: NodeJS.Platform = 'win32') => findClaude({
    platform, env: { Path: 'dirA;dirB' }, homeDir, exists: path => path === existing
  });

  it('finds it on the PATH, in its own folder, or in the npm package', () => {
    const inNpm = join('dirB', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
    expect(find(join('dirB', 'claude.exe'))).toBe(join('dirB', 'claude.exe'));
    expect(find(installed + '.exe')).toBe(installed + '.exe');
    expect(find(inNpm)).toBe(inNpm);
    expect(find(installed, 'linux')).toBe(installed);
  });

  it('says so when it is not there', () => {
    expect(find('elsewhere')).toBeNull();
  });
});

function setup({ exists = true, status = '{"loggedIn":true}' } = {}) {
  const program = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: jest.fn() });
  (spawn as jest.Mock).mockReset().mockReturnValue(program);
  (execFile as unknown as jest.Mock).mockReset().mockImplementation((_file, _args, _options, done) => done(null, status));
  const provider = createClaudeCode({
    platform: 'linux', env: { PATH: '', CLAUDE_CODE_USE_BEDROCK: '1', CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_CODE_SESSION_ID: 'x' }, homeDir, exists: () => exists, workDir: 'empty'
  });
  const sent: Record<string, unknown>[] = [];
  program.stdin.on('data', (data: Buffer) => data.toString().trim().split('\n').forEach(line => sent.push(JSON.parse(line))));
  const say = (message: object) => program.stdout.write(JSON.stringify(message) + '\n');
  return { program, provider, sent, say };
}

const tool: AiTool = {
  name: 'run', description: 'Runs', inputSchema: {}, run: jest.fn(async () => ({ text: 'page', isError: false, images: ['UE5H'] }))
};

describe('createClaudeCode()', () => {
  it('tells what is missing before it can be used', async () => {
    expect(await setup({ exists: false }).provider.check()).toBe('notInstalled');
    expect(await setup({ status: '{"loggedIn":false}' }).provider.check()).toBe('notLoggedIn');
    expect(await setup().provider.check()).toBeNull();
  });

  it('starts it with our tools only, without the marks of the Claude Code it may run in', async () => {
    const { provider } = setup();
    await provider.start({ system: 'guide', tools: [tool], onText: jest.fn() });
    const [, args, { env }] = (spawn as jest.Mock).mock.calls[0];
    expect(args.slice(args.indexOf('--tools'), args.indexOf('--tools') + 2)).toEqual(['--tools', '']);
    expect(args).toEqual(expect.arrayContaining(['--strict-mcp-config', '--no-session-persistence']));
    expect(env).toEqual({ PATH: '', CLAUDE_CODE_USE_BEDROCK: '1' });
  });

  it('runs a tool for it, and gives back text and pictures', async () => {
    const { provider, say, sent } = setup();
    await provider.start({ system: '', tools: [tool], onText: jest.fn() });
    say({ type: 'control_request', request_id: 'r1', request: { subtype: 'mcp_message', message: { id: 5, method: 'tools/call', params: { name: 'run', arguments: { code: 'x' } } } } });
    await settle();
    expect(tool.run).toHaveBeenCalledWith({ code: 'x' });
    expect(sent[sent.length - 1]).toMatchObject({
      type: 'control_response', response: { request_id: 'r1', response: { mcp_response: { id: 5, result: { content: [{ type: 'text', text: 'page' }, { type: 'image', data: 'UE5H' }] } } } }
    });
  });

  it('gives what it says, and ends the turn with its result', async () => {
    const { provider, say, sent } = setup();
    const onText = jest.fn();
    const agent = await provider.start({ system: '', tools: [], onText });
    const turn = agent.prompt('hello');
    await settle();
    expect(sent[sent.length - 1]).toEqual({ type: 'user', message: { role: 'user', content: 'hello' } });
    say({ type: 'assistant', message: { content: [{ type: 'text', text: 'hi' }, { type: 'tool_use' }] } });
    say({ type: 'result', is_error: false });
    expect(await turn).toEqual({});
    expect(onText.mock.calls).toEqual([['hi']]);
  });

  it('tells a stop from an error', async () => {
    const { provider, say } = setup();
    const agent = await provider.start({ system: '', tools: [], onText: jest.fn() });
    const stopped = agent.prompt('a');
    agent.interrupt();
    say({ type: 'result', is_error: true, result: 'interrupted' });
    expect(await stopped).toEqual({ stopped: true });
    const failed = agent.prompt('b');
    say({ type: 'result', is_error: true, result: 'Usage limit reached' });
    expect(await failed).toEqual({ error: 'Usage limit reached' });
  });

  it('ends the turn when the program ends', async () => {
    const { provider, program } = setup();
    const agent = await provider.start({ system: '', tools: [], onText: jest.fn() });
    const turn = agent.prompt('a');
    program.stderr.write('No connection');
    await settle();
    program.emit('exit', 1);
    expect(await turn).toEqual({ error: 'No connection' });
    expect(agent.isRunning()).toBe(false);
    expect(await agent.prompt('b')).toEqual({ error: 'No connection' });
  });
});

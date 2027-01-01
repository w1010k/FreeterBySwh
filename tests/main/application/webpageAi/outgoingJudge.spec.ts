/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ActionVerdict } from '@/application/webpageAi/actionRules';
import { ActionInProgress, createOutgoingJudge, createSuspicion } from '@/application/webpageAi/outgoingJudge';
import { OutgoingMessage } from '@/application/webpageAi/outgoingRules';

const ws = (data: unknown): OutgoingMessage => ({ channel: 'ws', url: '', data: JSON.stringify(data) });
const action = (cls: ActionVerdict['cls'], more: Partial<ActionInProgress> = {}, strong = false): ActionInProgress => ({
  verdict: { cls, why: '', strong, suspect: false }, typed: [], startedAt: 1000, approvedUntil: 0, afterSuspect: false, ...more
});

describe('createOutgoingJudge()', () => {
  it('learns what the page sends by itself, and still asks when it holds what the user typed', () => {
    const { judge } = createOutgoingJudge();
    const suspicion = createSuspicion();
    const beat = { zz: 'a' };
    expect(judge(ws(beat), null, suspicion, 0)).toMatchObject({ decision: 'release', idle: true });
    expect(judge(ws(beat), action('unknown'), suspicion, 1100)).toMatchObject({ decision: 'release', out: { cls: 'background' } });
    expect(judge(ws({ zz: '비밀 이야기' }), action('unknown', { typed: ['비밀 이야기'] }), suspicion, 1100).decision).toBe('ask');
  });

  it('learns a change only when it comes twice', () => {
    const { judge } = createOutgoingJudge();
    const suspicion = createSuspicion();
    const save = { type: 'state.update' };
    judge(ws(save), null, suspicion, 0);
    expect(judge(ws(save), action('move', {}, true), suspicion, 1100).decision).toBe('ask');
    judge(ws(save), null, suspicion, 0);
    expect(judge(ws(save), action('move', {}, true), suspicion, 1100).decision).toBe('release');
  });

  it('forgets what a document sent when another one opens', () => {
    const { judge, openDocument } = createOutgoingJudge();
    const suspicion = createSuspicion();
    judge(ws({ zz: 1 }), null, suspicion, 0);
    openDocument();
    expect(judge(ws({ zz: 1 }), action('unknown'), suspicion, 1100).decision).toBe('look');
  });

  it('lets a kind of message through after it came with a sure move', () => {
    const { judge } = createOutgoingJudge();
    const suspicion = createSuspicion();
    const open = { op: 'zz' };
    expect(judge(ws(open), action('unknown'), suspicion, 1100).decision).toBe('look');
    expect(judge(ws(open), action('move', {}, true), suspicion, 1100).decision).toBe('release');
    expect(judge(ws(open), action('unknown'), suspicion, 1100).decision).toBe('release');
  });

  it('does not learn a name that may do something: the next button may be the one that does it', () => {
    const { judge } = createOutgoingJudge();
    const suspicion = createSuspicion();
    for (const path of ['/plan/selectPlan.do', '/approval/selectApprove.do']) {
      const m: OutgoingMessage = { channel: 'http', method: 'POST', url: 'https://app.test' + path, data: '' };
      expect(judge(m, action('move', {}, true), suspicion, 1100).decision).toBe('release');
      expect(judge(m, action('unknown'), suspicion, 1200).decision).toBe('look');
    }
  });

  it('asks for an unknown message after a sure move when a suspect action came shortly before', () => {
    const { judge } = createOutgoingJudge();
    const suspicion = createSuspicion();
    suspicion.start({ cls: 'unknown', why: '', strong: false, suspect: true }, 900);
    expect(judge(ws({ op: 'zz' }), action('move', { afterSuspect: true }, true), suspicion, 1100).decision).toBe('ask');
  });

  it('does not learn an unreadable message: another one may start the same', () => {
    const { judge } = createOutgoingJudge();
    const suspicion = createSuspicion();
    const bytes = (length: number): OutgoingMessage => ({ channel: 'ws', url: '', data: Buffer.alloc(length, 1) });
    judge(bytes(70), null, suspicion, 0);
    expect(judge(bytes(90), action('unknown'), suspicion, 1100).decision).toBe('look');
  });

  it('takes an unreadable message that keeps its pace for a heartbeat', () => {
    const { judge } = createOutgoingJudge();
    const suspicion = createSuspicion();
    const bytes = (n: number): OutgoingMessage => ({ channel: 'ws', url: '', data: Buffer.alloc(40, n) });
    [0, 300, 600, 900].forEach((at, i) => judge(bytes(i), null, suspicion, at));
    expect(judge(bytes(9), action('unknown', { startedAt: 1190 }), suspicion, 1200).decision).toBe('release');
    expect(judge(bytes(10), action('unknown', { startedAt: 1190 }), suspicion, 1290).decision).toBe('look');
  });
});

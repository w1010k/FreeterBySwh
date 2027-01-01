/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AiPage, CdpParams, CdpResult } from '@/infra/webpageAi/aiPage';

export interface SnapshotOptions {
  scope?: 'only_within_viewport' | 'full_page' | 'subtree';
  /** With `subtree`: the DOM node (`backendNodeId`) to start at. */
  root?: number;
  frameId?: string;
  includeStableLocator?: boolean;
  maxResultLength?: number;
}

interface AxNode {
  nodeId: string;
  ignored?: boolean;
  role?: { value?: string };
  name?: { value?: string };
  value?: { value?: unknown };
  properties?: { name: string; value?: { value?: unknown } }[];
  childIds?: string[];
  backendDOMNodeId?: number;
}

interface FrameNodes {
  id: string;
  sessionId?: string;
  parent: FrameNodes | null;
  /** The DOM node of the <iframe> in the parent. */
  ownerNode?: number;
  nodes: AxNode[];
  byId: Map<string, AxNode>;
}

interface FrameTree {
  frame: { id: string };
  childFrames?: FrameTree[];
}

type Rect = readonly [x: number, y: number, width: number, height: number];

/** What of a frame is on the screen, in its own coordinates. */
interface View {
  scrollX: number;
  scrollY: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface TextEntry {
  text: string;
  entries: readonly [];
}

interface RoleEntry {
  frame: FrameNodes;
  node?: number;
  role: string;
  name: string;
  states: string[];
  url?: string;
  canAct: boolean;
  /** The role differs from what the engine calls it, so a selector by role would not find it. */
  isRenamed: boolean;
  entries: Entry[];
  ref?: SnapshotRef;
}

type Entry = TextEntry | RoleEntry;

export interface SnapshotRef {
  refId: number;
  backendNodeId?: number;
  role: string;
  name: string;
  frameId?: string;
  loc?: string;
}

const actRoles = new Set('button link textbox searchbox combobox checkbox radio switch tab menuitem menuitemcheckbox menuitemradio option slider spinbutton listbox treeitem iframe canvas'.split(' '));
const roleNames: Record<string, string> = {
  RootWebArea: 'root', PdfRoot: 'root', generic: 'container', none: 'container', Section: 'container', LabelText: 'container', MenuListPopup: 'container',
  StaticText: 'text', Iframe: 'iframe', IframePresentational: 'iframe', Canvas: 'canvas', Date: 'textbox', DateTime: 'textbox', InputTime: 'textbox',
  ColorWell: 'button', DisclosureTriangle: 'button', SvgRoot: 'svg_root', LayoutTable: 'table', LayoutTableRow: 'row', LayoutTableCell: 'cell'
};
const maxValueLength = 500;
const maxLocatorName = 80;
const maxLocatorHref = 200;

let lastRef = 0;

const isText = (entry: Entry): entry is TextEntry => 'text' in entry;

/** Reads the accessibility trees of the page and of every frame in it, cross-site ones too. */
async function readFrames({ guest, children }: AiPage): Promise<FrameNodes[]> {
  const send = (method: string, params: CdpParams, sessionId?: string): Promise<CdpResult> => guest.debugger.sendCommand(method, params, sessionId);
  const frames: FrameNodes[] = [];

  const addFrame = async (tree: FrameTree, sessionId: string | undefined, parent: FrameNodes | null, owner?: number): Promise<void> => {
    const { id } = tree.frame;
    const nodes: AxNode[] = await send('Accessibility.getFullAXTree', { frameId: id }, sessionId).then(result => result.nodes, () => []);
    const ownerNode = owner ?? (parent ? await send('DOM.getFrameOwner', { frameId: id }, parent.sessionId).then(result => result.backendNodeId, () => undefined) : undefined);
    const frame: FrameNodes = { id, sessionId, parent, ownerNode, nodes, byId: new Map(nodes.map(node => [node.nodeId, node])) };
    frames.push(frame);
    for (const child of tree.childFrames ?? []) {
      await addFrame(child, sessionId, frame);
    }
  };
  const addSession = async (sessionId: string | undefined, parent: FrameNodes | null, owner?: number): Promise<void> => {
    await send('Accessibility.enable', {}, sessionId).catch(() => undefined);
    await send('DOM.enable', {}, sessionId).catch(() => undefined);
    const { frameTree } = await send('Page.getFrameTree', {}, sessionId);
    await addFrame(frameTree, sessionId, parent, owner);
  };

  await addSession(undefined, null);
  const left = new Map(children);
  for (let found = true; found && left.size > 0;) {
    found = false;
    for (const [targetId, sessionId] of [...left]) {
      for (const sessionOfParent of new Set(frames.map(frame => frame.sessionId))) {
        const owner = await send('DOM.getFrameOwner', { frameId: targetId }, sessionOfParent).then(result => result.backendNodeId as number, () => null);
        const parent = owner !== null && frames.find(frame => frame.sessionId === sessionOfParent && frame.nodes.some(node => node.backendDOMNodeId === owner));
        if (owner !== null && parent) {
          left.delete(targetId);
          found = await addSession(sessionId, parent, owner).then(() => true, () => found);
          break;
        }
      }
    }
  }
  return frames;
}

/** Tells whether a node is on the screen. Null: the node has no box. */
type Visibility = (frameId: string, node: number | undefined) => boolean | null;

async function readVisibility({ guest }: AiPage, frames: readonly FrameNodes[]): Promise<Visibility> {
  const send = (method: string, params: CdpParams, sessionId?: string): Promise<CdpResult> => guest.debugger.sendCommand(method, params, sessionId);
  const boxes = new Map<string, Rect>();
  const views = new Map<string, View>();

  const readSession = async (sessionId: string | undefined) => {
    const { strings, documents } = await send('DOMSnapshot.captureSnapshot', { computedStyles: [], includeDOMRects: true }, sessionId);
    const { cssVisualViewport: { clientWidth, clientHeight } } = await send('Page.getLayoutMetrics', {}, sessionId);
    const ratio = (await send('Runtime.evaluate', { expression: 'devicePixelRatio', returnByValue: true }, sessionId)).result.value || 1;
    for (const { frameId, scrollOffsetX = 0, scrollOffsetY = 0, layout, nodes } of documents) {
      const id = strings[frameId];
      views.set(id, { scrollX: scrollOffsetX / ratio, scrollY: scrollOffsetY / ratio, left: 0, top: 0, right: clientWidth, bottom: clientHeight });
      layout.nodeIndex.forEach((nodeIndex: number, i: number) => {
        const key = `${id}:${nodes.backendNodeId[nodeIndex]}`;
        const box = layout.bounds[i].map((value: number) => value / ratio) as unknown as Rect;
        const known = boxes.get(key);
        if (!known || box[2] * box[3] > known[2] * known[3]) {
          boxes.set(key, box);
        }
      });
    }
  };
  for (const sessionId of new Set(frames.map(frame => frame.sessionId))) {
    await readSession(sessionId).catch(() => undefined);
  }

  for (const { id, parent, ownerNode } of frames) {
    const view = views.get(id);
    const outer = parent && views.get(parent.id);
    const box = parent && boxes.get(`${parent.id}:${ownerNode}`);
    if (view && outer && box) {
      const x = box[0] - outer.scrollX;
      const y = box[1] - outer.scrollY;
      view.left = Math.max(0, outer.left - x);
      view.top = Math.max(0, outer.top - y);
      view.right = Math.min(box[2], outer.right - x);
      view.bottom = Math.min(box[3], outer.bottom - y);
    }
  }
  return (frameId, node) => {
    const box = boxes.get(`${frameId}:${node}`);
    const view = views.get(frameId);
    if (!box || !view) {
      return null;
    }
    const x = box[0] - view.scrollX;
    const y = box[1] - view.scrollY;
    return x < view.right && y < view.bottom && x + box[2] > view.left && y + box[3] > view.top;
  };
}

const hasValue = (role: string, { value }: AxNode) => (
  value?.value !== undefined && value.value !== '' && /textbox|searchbox|combobox|slider|spinbutton/.test(role)
);
const roleOf = ({ role }: AxNode) => roleNames[role?.value ?? ''] ?? role?.value ?? '';

function statesOf(role: string, node: AxNode, isHidden: boolean, property: (name: string) => unknown): string[] {
  const states: string[] = [];
  if (hasValue(role, node)) {
    states.push(`value=${JSON.stringify(isHidden ? '(hidden)' : String(node.value?.value).slice(0, maxValueLength))}`);
  }
  for (const name of ['checked', 'selected', 'expanded', 'disabled', 'pressed', 'required']) {
    const state = property(name);
    if (state === true || state === 'true') {
      states.push(name);
    } else if (state === 'mixed') {
      states.push(`${name}=mixed`);
    } else if (name === 'expanded' && state === false) {
      states.push('collapsed');
    }
  }
  return states;
}

const withoutSpaces = (text: string) => text.replace(/\s/g, '');

type IsSecret = (sessionId: string | undefined, frameId: string, backendNodeId: number) => Promise<boolean>;

/**
 * The filled fields whose value the AI must not see. One that cannot be read counts as one. The accessibility tree
 * gives the number in a card field as it is.
 */
async function findSecrets(frames: readonly FrameNodes[], isSecret: IsSecret): Promise<ReadonlySet<AxNode>> {
  const secrets = new Set<AxNode>();
  await Promise.all(frames.flatMap(({ id, sessionId, nodes }) => nodes.filter(node => hasValue(roleOf(node), node)).map(async node => {
    if (node.backendDOMNodeId === undefined || await isSecret(sessionId, id, node.backendDOMNodeId).catch(() => true)) {
      secrets.add(node);
    }
  })));
  return secrets;
}

/** Turns the accessibility nodes into the lines of the snapshot, as ego lite writes them. */
function createReader(frames: readonly FrameNodes[], secrets: ReadonlySet<AxNode>, isInView: Visibility | null) {
  const acting: RoleEntry[] = [];

  const readNode = (frame: FrameNodes, node: AxNode): Entry[] => {
    const engineRole = node.role?.value ?? '';
    const role = roleOf(node);
    const isSecret = secrets.has(node);
    const name = String(node.name?.value ?? '').replace(/\s+/g, ' ').trim();
    const domNode = node.backendDOMNodeId;
    const inView = isInView && role !== 'root' ? isInView(frame.id, domNode) : true;
    const property = (key: string) => node.properties?.find(item => item.name === key)?.value?.value;

    const children = (isSecret ? [] : node.childIds ?? []).map(id => frame.byId.get(id)).filter(child => child !== undefined);
    let entries = children.flatMap(child => readNode(frame, child));
    if (role === 'iframe' && inView === false) {
      return [];
    }
    for (const child of frames.filter(({ parent, ownerNode }) => parent === frame && ownerNode === domNode)) {
      entries.push(...(child.nodes[0] ? readNode(child, child.nodes[0]) : []));
    }

    if (engineRole === 'InlineTextBox' || engineRole === 'LineBreak') {
      return [];
    }
    if (node.ignored && role !== 'iframe') {
      return entries;
    }
    if (role === 'text') {
      return name && inView !== false ? [{ text: name, entries: [] }] : [];
    }
    if (entries.length === 0 && (inView === false || (inView === null && !name))) {
      return [];
    }

    const url = role === 'link' ? property('url') as string | undefined : undefined;
    const canAct = role !== 'root' && (actRoles.has(role) || !!property('focusable'));
    const entry: RoleEntry = {
      frame, node: domNode, role, name, url, canAct, entries: [], states: statesOf(role, node, isSecret, property), isRenamed: role !== engineRole && role !== 'iframe'
    };
    if (canAct) {
      acting.push(entry);
    }
    const saysNameAgain = !!name && role !== 'root' && role !== 'iframe' && entries.length > 0 && entries.every(isText)
      && withoutSpaces(entries.map(child => (isText(child) ? child.text : '')).join('')) === withoutSpaces(name);
    if (saysNameAgain) {
      entries = [];
    }
    entry.entries = entries;
    return role !== 'root' && entries.length === 0 && inView === false ? [] : [entry];
  };
  return { readNode, acting };
}

function findEntry(entries: readonly Entry[], node: number, frameId: string | undefined): RoleEntry | null {
  for (const entry of entries) {
    if (isText(entry)) {
      continue;
    }
    if (entry.node === node && (frameId === undefined || entry.frame.id === frameId)) {
      return entry;
    }
    const found = findEntry(entry.entries, node, frameId);
    if (found) {
      return found;
    }
  }
  return null;
}

function hrefOf({ url }: RoleEntry): string | null {
  if (!url || !URL.canParse(url)) {
    return null;
  }
  const { pathname, search, hash } = new URL(url);
  return pathname + search + hash;
}

/** Gives the entries that can be acted on a ref, and a selector for later when it finds exactly one element. */
function addRefs(entries: readonly RoleEntry[], topFrame: FrameNodes, pageUrl: string, withLocator: boolean): SnapshotRef[] {
  const counts = new Map<string, number>();
  const count = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const entry of entries) {
    count(`${entry.role}\n${entry.name}`);
    count(`href\n${hrefOf(entry)}`);
  }
  const pageOrigin = URL.canParse(pageUrl) ? new URL(pageUrl).origin : '';
  const locatorOf = (entry: RoleEntry): string | undefined => {
    const href = hrefOf(entry);
    if (href && href.length < maxLocatorHref && counts.get(`href\n${href}`) === 1 && new URL(entry.url ?? '').origin === pageOrigin) {
      return `href:${href}`;
    }
    const isUsable = !entry.isRenamed && entry.name && entry.name.length < maxLocatorName && !/["\]\\]/.test(entry.name);
    return isUsable && counts.get(`${entry.role}\n${entry.name}`) === 1 ? `role:${entry.role}[name="${entry.name}"]` : undefined;
  };
  return entries.map(entry => {
    const loc = withLocator ? locatorOf(entry) : undefined;
    entry.ref = {
      refId: ++lastRef, backendNodeId: entry.node, role: entry.role, name: entry.name,
      ...(entry.frame !== topFrame && { frameId: entry.frame.id }), ...(loc && { loc })
    };
    return entry.ref;
  });
}

function toLines(entries: readonly Entry[], depth = 0): string[] {
  const indent = '  '.repeat(depth);
  return entries.flatMap(entry => {
    if (isText(entry)) {
      return [`${indent}text ${JSON.stringify(entry.text)}`];
    }
    const { role, name, states, ref, url } = entry;
    const details = [ref && `ref=${ref.refId}`, ref?.loc && `loc=${ref.loc}`, url && `url=${url}`].filter(Boolean);
    const line = [role, name && role !== 'root' ? JSON.stringify(name) : '', ...states, details.length > 0 ? `[${details.join(', ')}]` : ''].filter(Boolean).join(' ');
    return [indent + line, ...toLines(entry.entries, depth + 1)];
  });
}

/**
 * Writes down a page like `ego.snapshot()` of ego lite, which is part of its engine: here it comes from the accessibility tree
 * and the DOM snapshot of CDP. The refs in it are the ones the SDK acts on.
 */
export async function captureSnapshot(page: AiPage, options: SnapshotOptions, isSecret: IsSecret): Promise<{ content: string; refs: SnapshotRef[] }> {
  const { scope, root, frameId, includeStableLocator = true, maxResultLength = 0 } = options;
  const frames = await readFrames(page);
  const secrets = await findSecrets(frames, isSecret);
  const { readNode, acting } = createReader(frames, secrets, scope === 'only_within_viewport' ? await readVisibility(page, frames) : null);
  let entries = frames[0].nodes[0] ? readNode(frames[0], frames[0].nodes[0]) : [];

  if (scope === 'subtree' && root !== undefined) {
    const found = findEntry(entries, root, frameId);
    const frame = frames.find(({ id, nodes }) => (!frameId || id === frameId) && nodes.some(node => node.backendDOMNodeId === root));
    const node = frame?.nodes.find(item => item.backendDOMNodeId === root);
    if (!found && !(frame && node)) {
      throw Object.assign(new Error('Snapshot root not found'), { code: 'EGO_SNAPSHOT_FAILED' });
    }
    entries = found ? [found] : frame && node ? readNode(frame, { ...node, ignored: false }) : [];
  }

  const shown = new Set<Entry>();
  const show = (list: readonly Entry[]) => list.forEach(entry => { shown.add(entry); show(entry.entries); });
  show(entries);
  const refs = addRefs(acting.filter(entry => shown.has(entry)), frames[0], page.guest.getURL(), includeStableLocator);
  const content = toLines(entries).join('\n');
  return { content: maxResultLength > 0 ? content.slice(0, maxResultLength) : content, refs };
}

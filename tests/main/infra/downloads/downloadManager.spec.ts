/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

jest.mock('electron', () => {
  const { EventEmitter } = jest.requireActual<typeof import('node:events')>('node:events');
  return {
    app: Object.assign(new EventEmitter(), { getPath: () => (process.platform === 'win32' ? 'C:\\Users\\me\\Downloads' : '/home/me/Downloads') }),
    session: { defaultSession: new EventEmitter() },
  };
}, { virtual: true });
jest.mock('node:original-fs', () => ({ existsSync: () => false }), { virtual: true });

import { createDownloadManager, resolveUniqueSavePath } from '@/infra/downloads/downloadManager';
import { app, session } from 'electron';
import { EventEmitter } from 'node:events';

const sep = process.platform === 'win32' ? '\\' : '/';
const p = (...parts: string[]) => parts.join(sep);
const root = process.platform === 'win32' ? 'C:' : '';

describe('DownloadManager', () => {
  beforeEach(() => {
    app.removeAllListeners();
    session.defaultSession.removeAllListeners();
  });

  const download = (filename = 'a.txt') => Object.assign(new EventEmitter(), {
    getFilename: () => filename,
    setSavePath: jest.fn(),
  });

  it('should use the default folder instead of a relative custom folder', () => {
    const manager = createDownloadManager();
    manager.setDownloadDir('relative' + sep + 'dl');
    const item = download();

    session.defaultSession.emit('will-download', {}, item);

    expect(item.setSavePath).toHaveBeenCalledWith(p(app.getPath('downloads'), 'a.txt'));
  });

  it('should reserve distinct paths for simultaneous downloads across sessions', () => {
    const manager = createDownloadManager();
    manager.setDownloadDir(p(root, 'dl'));
    const otherSession = new EventEmitter();
    app.emit('session-created', otherSession);
    const first = download();
    const second = download();

    session.defaultSession.emit('will-download', {}, first);
    otherSession.emit('will-download', {}, second);

    expect(first.setSavePath).toHaveBeenCalledWith(p(root, 'dl', 'a.txt'));
    expect(second.setSavePath).toHaveBeenCalledWith(p(root, 'dl', 'a (1).txt'));
  });

  it.each(['completed', 'cancelled', 'interrupted'])('should release a reservation when a download is %s', state => {
    const manager = createDownloadManager();
    manager.setDownloadDir(p(root, 'dl'));
    const first = download();
    const second = download();
    session.defaultSession.emit('will-download', {}, first);
    session.defaultSession.emit('will-download', {}, second);
    first.emit('done', {}, state);
    const third = download();
    session.defaultSession.emit('will-download', {}, third);

    expect(second.setSavePath).toHaveBeenCalledWith(p(root, 'dl', 'a (1).txt'));
    expect(third.setSavePath).toHaveBeenCalledWith(p(root, 'dl', 'a.txt'));
  });

  it('should release the path if setting it fails', () => {
    createDownloadManager().setDownloadDir(p(root, 'dl'));
    const first = download();
    first.setSavePath.mockImplementation(() => { throw new Error('refused'); });
    session.defaultSession.emit('will-download', {}, first);
    const second = download();
    session.defaultSession.emit('will-download', {}, second);

    expect(second.setSavePath).toHaveBeenCalledWith(p(root, 'dl', 'a.txt'));
  });

  it('should treat differently cased Windows paths as one reservation', () => {
    createDownloadManager().setDownloadDir(p(root, 'dl'));
    const first = download('a.txt');
    const second = download('A.txt');
    session.defaultSession.emit('will-download', {}, first);
    session.defaultSession.emit('will-download', {}, second);

    expect(second.setSavePath).toHaveBeenCalledWith(p(root, 'dl', process.platform === 'win32' ? 'A (1).txt' : 'A.txt'));
  });
});

describe('resolveUniqueSavePath()', () => {
  it('should use the plain path when nothing collides', () => {
    expect(resolveUniqueSavePath(p(root, 'dl'), 'a.txt', () => false)).toBe(p(root, 'dl', 'a.txt'));
  });

  it('should append " (n)" before the extension on collision, picking the first free n', () => {
    const taken = new Set([p(root, 'dl', 'a.txt'), p(root, 'dl', 'a (1).txt')]);
    expect(resolveUniqueSavePath(p(root, 'dl'), 'a.txt', path => taken.has(path))).toBe(p(root, 'dl', 'a (2).txt'));
  });

  it('should handle filenames without an extension', () => {
    const taken = new Set([p(root, 'dl', 'README')]);
    expect(resolveUniqueSavePath(p(root, 'dl'), 'README', path => taken.has(path))).toBe(p(root, 'dl', 'README (1)'));
  });

  it('should only suffix the base name, keeping multi-dot extensions intact', () => {
    const taken = new Set([p(root, 'dl', 'archive.tar.gz')]);
    expect(resolveUniqueSavePath(p(root, 'dl'), 'archive.tar.gz', path => taken.has(path))).toBe(p(root, 'dl', 'archive.tar (1).gz'));
  });
});

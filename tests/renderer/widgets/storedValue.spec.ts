/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createStoredValue } from '@/widgets/storedValue';

const tick = async () => { await Promise.resolve(); await Promise.resolve(); };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function setup(options?: { isPreview?: boolean; saveDelay?: number; merge?: (stored: string, saved: string) => string; replaceUnread?: boolean }) {
  const reads: ReturnType<typeof deferred<string>>[] = [];
  const read = jest.fn(() => {
    const next = deferred<string>();
    reads.push(next);
    return next.promise;
  });
  const write = jest.fn();
  const onLoad = jest.fn();
  const onLoadFail = jest.fn();
  const stored = createStoredValue<string>({ read, write, onLoad, onLoadFail, isPreview: false, ...options });
  return { stored, reads, write, onLoad, onLoadFail };
}

describe('createStoredValue()', () => {
  it('delivers the read value and does not write it back', async () => {
    const { stored, reads, write, onLoad } = setup();
    stored.load();
    reads[0].resolve('stored');
    await tick();
    expect(onLoad).toHaveBeenCalledWith('stored');
    expect(write).not.toHaveBeenCalled();
  });

  it('holds a save until the first read ends, then lets it win', async () => {
    const { stored, reads, write, onLoad } = setup();
    stored.load();
    stored.save('typed');
    expect(write).not.toHaveBeenCalled();
    reads[0].resolve('stored');
    await tick();
    expect(onLoad).toHaveBeenCalledWith('typed');
    expect(write).toHaveBeenCalledWith('typed');
    expect(onLoad.mock.invocationCallOrder[0]).toBeLessThan(write.mock.invocationCallOrder[0]);
  });

  it('merges a held save with the stored value, when merge is given', async () => {
    const { stored, reads, write } = setup({ merge: (a, b) => `${b},${a}` });
    stored.load();
    stored.save('new');
    reads[0].resolve('old');
    await tick();
    expect(write).toHaveBeenCalledWith('new,old');
  });

  it('never writes after a failed read, until a later read succeeds', async () => {
    const { stored, reads, write, onLoadFail } = setup();
    stored.load();
    expect(stored.save('held')).toBe(true);
    reads[0].reject(new Error('EACCES'));
    await tick();
    expect(onLoadFail).toHaveBeenCalledTimes(1);
    expect(stored.save('after failure')).toBe(false);
    expect(write).not.toHaveBeenCalled();

    stored.load();
    reads[1].resolve('stored');
    await tick();
    stored.save('after recovery');
    expect(write.mock.calls).toEqual([['after recovery']]);
  });

  it('with replaceUnread, saves at once without waiting for the read, and ignores that read', async () => {
    const { stored, reads, write, onLoad } = setup({ replaceUnread: true });
    stored.load();
    stored.save('picked');
    expect(write.mock.calls).toEqual([['picked']]);
    stored.close();
    reads[0].resolve('stored');
    await tick();
    expect(onLoad).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('with replaceUnread, a failed read allows saves', async () => {
    const { stored, reads, write, onLoad, onLoadFail } = setup({ replaceUnread: true });
    stored.load();
    reads[0].reject(new Error('EBUSY'));
    await tick();
    expect(stored.save('later')).toBe(true);
    expect(write.mock.calls).toEqual([['later']]);
    expect(onLoad).not.toHaveBeenCalled();
    expect(onLoadFail).not.toHaveBeenCalled();
  });

  it('blocks writes after a reload fails', async () => {
    const { stored, reads, write, onLoadFail } = setup();
    stored.load();
    reads[0].resolve('v1');
    await tick();
    stored.load();
    reads[1].reject(new Error('EACCES'));
    await tick();
    expect(onLoadFail).toHaveBeenCalledTimes(1);
    stored.save('v1 edited');
    expect(write).not.toHaveBeenCalled();
  });

  it('drops a delayed save when a reload fails before it was written', async () => {
    jest.useFakeTimers();
    try {
      const { stored, reads, write } = setup({ saveDelay: 800 });
      stored.load();
      reads[0].resolve('one');
      await tick();
      stored.save('two');
      stored.load();
      reads[1].reject(new Error('EBUSY'));
      await tick();
      jest.advanceTimersByTime(800);
      stored.close();
      expect(write).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('ignores a read outdated by a newer read or by a save', async () => {
    const { stored, reads, write, onLoad, onLoadFail } = setup();
    stored.load();
    stored.load();
    reads[1].resolve('newer');
    await tick();
    reads[0].resolve('older');
    await tick();
    expect(onLoad.mock.calls).toEqual([['newer']]);

    stored.load();
    stored.save('edit');
    reads[2].reject(new Error('EACCES'));
    await tick();
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(onLoadFail).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledWith('edit');
  });

  it('never writes in a preview, but still lets a value set before the read win', async () => {
    const { stored, reads, write, onLoad } = setup({ isPreview: true, saveDelay: 100 });
    stored.load();
    stored.save('typed');
    reads[0].resolve('stored');
    await tick();
    expect(onLoad).toHaveBeenCalledWith('typed');
    stored.save('typed more');
    stored.flush();
    stored.close();
    expect(write).not.toHaveBeenCalled();
  });

  it('delays writes by saveDelay, and flush() and close() write the last one at once', async () => {
    jest.useFakeTimers();
    try {
      const { stored, reads, write } = setup({ saveDelay: 800 });
      stored.load();
      reads[0].resolve('');
      await tick();
      stored.save('a');
      jest.advanceTimersByTime(799);
      stored.save('ab');
      jest.advanceTimersByTime(799);
      expect(write).not.toHaveBeenCalled();
      jest.advanceTimersByTime(1);
      expect(write.mock.calls).toEqual([['ab']]);
      stored.save('abc');
      stored.flush();
      expect(write).toHaveBeenLastCalledWith('abc');
      stored.save('abcd');
      stored.close();
      expect(write).toHaveBeenLastCalledWith('abcd');
      expect(write).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });

  it('ignores a read that ends after close(), when nothing was saved before it', async () => {
    const { stored, reads, write, onLoad, onLoadFail } = setup();
    stored.load();
    stored.close();
    reads[0].resolve('stored');
    await tick();
    expect(onLoad).not.toHaveBeenCalled();
    expect(onLoadFail).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('writes a held save, merged, when the first read ends after close()', async () => {
    const { stored, reads, write, onLoad } = setup({ saveDelay: 800, merge: (a, b) => `${b},${a}` });
    stored.load();
    stored.save('new');
    stored.close();
    expect(write).not.toHaveBeenCalled();
    reads[0].resolve('old');
    await tick();
    expect(write.mock.calls).toEqual([['new,old']]);
    expect(onLoad).not.toHaveBeenCalled();
  });

  it('drops a held save when the first read fails after close(), and in a preview', async () => {
    const failing = setup();
    failing.stored.load();
    failing.stored.save('held');
    failing.stored.close();
    failing.reads[0].reject(new Error('EACCES'));
    const preview = setup({ isPreview: true });
    preview.stored.load();
    preview.stored.save('held');
    preview.stored.close();
    preview.reads[0].resolve('stored');
    await tick();
    expect(failing.write).not.toHaveBeenCalled();
    expect(failing.onLoadFail).not.toHaveBeenCalled();
    expect(preview.write).not.toHaveBeenCalled();
  });
});

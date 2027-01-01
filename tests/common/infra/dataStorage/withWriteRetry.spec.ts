import { createInMemoryDataStorage } from '@common/infra/dataStorage/inMemoryDataStorage';
import { withWriteRetry } from '@common/infra/dataStorage/withWriteRetry';
import { withJson } from '@common/infra/dataStorage/withJson';
import { setTextOnlyIfChanged } from '@common/infra/dataStorage/setTextOnlyIfChanged';

describe('withWriteRetry', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('blocks a copy when another key becomes pending during its flush', async () => {
    let finish!: () => void;
    const setText = jest.fn().mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }))
      .mockRejectedValue(new Error('full'));
    const storage = withWriteRetry({ ...createInMemoryDataStorage(), setText }, jest.fn());
    void storage.setText('sheet', 'new sheet');
    const flushed = storage.flushWritesOnce();
    void storage.setText('widths', 'new widths');
    finish();
    expect(await flushed).toBe(false);
    await storage.clear();
  });

  it('gives a read the text saved while that read was under way', async () => {
    let finishRead!: (text: string) => void;
    const getText = jest.fn(() => new Promise<string>(resolve => { finishRead = resolve; }));
    const setText = jest.fn(() => new Promise<void>(() => undefined));
    const storage = withWriteRetry({ ...createInMemoryDataStorage(), getText, setText }, jest.fn());
    const read = storage.getText('key');
    void storage.setText('key', 'new');
    finishRead('old');
    expect(await read).toBe('new');
  });

  it('retains failed data, limits timers, and resumes on flush', async () => {
    const raw = createInMemoryDataStorage();
    const setText = jest.fn().mockRejectedValue(new Error('full'));
    const onError = jest.fn();
    const storage = withWriteRetry({ ...raw, setText }, onError);
    const done = storage.setText('key', 'pending');
    expect(setText).toHaveBeenCalledTimes(1);
    await jest.runAllTimersAsync();
    expect(setText).toHaveBeenCalledTimes(3);
    expect(jest.getTimerCount()).toBe(0);
    expect(await storage.getText('key')).toBe('pending');
    expect(onError).toHaveBeenCalledTimes(1);
    setText.mockImplementation(raw.setText);
    storage.flushWrites();
    await done;
    expect(await raw.getText('key')).toBe('pending');
  });

  it('serializes newer saves behind a failed in-flight write and never retries stale data', async () => {
    const raw = createInMemoryDataStorage();
    let fail!: (error: Error) => void;
    const setText = jest.fn().mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { fail = reject; }))
      .mockImplementation(raw.setText);
    const storage = withWriteRetry({ ...raw, setText }, jest.fn());
    const first = storage.setText('key', 'old');
    const latest = storage.setText('key', 'new');
    expect(await storage.getText('key')).toBe('new');
    expect(setText).toHaveBeenCalledTimes(1);
    fail(new Error('full'));
    await Promise.all([first, latest]);
    await jest.runAllTimersAsync();
    expect(setText.mock.calls.map(call => call[1])).toEqual(['old', 'new']);
    expect(await raw.getText('key')).toBe('new');
  });

  describe('a flush while an older text is still being written', () => {
    const setup = () => {
      const raw = createInMemoryDataStorage();
      const writes: { finish: () => Promise<void>; fail: () => void }[] = [];
      const setText = jest.fn((key: string, text: string) => new Promise<void>((resolve, reject) => {
        writes.push({ finish: async () => { await raw.setText(key, text); resolve(); }, fail: () => reject(new Error('full')) });
      }));
      const onError = jest.fn();
      const storage = withWriteRetry({ ...raw, setText }, onError);
      const isDone = jest.fn();
      void storage.setText('key', 'old');
      void storage.setText('key', 'new').then(isDone);
      const sent = () => setText.mock.calls.map(call => call[1]);
      return { raw, writes, onError, storage, isDone, sent };
    };

    it('sends the newest text at once, and only once: the page may be gone before the older one is written', async () => {
      const { raw, writes, storage, isDone, sent } = setup();
      storage.flushWrites();
      storage.flushWrites();
      expect(sent()).toEqual(['old', 'new']);
      await writes[0].finish();
      await jest.runAllTimersAsync();
      expect(isDone).not.toHaveBeenCalled();
      expect(await storage.getText('key')).toBe('new');
      storage.flushWrites();
      await writes[1].finish();
      await jest.runAllTimersAsync();
      expect(isDone).toHaveBeenCalledTimes(1);
      expect(await raw.getText('key')).toBe('new');
      expect(sent()).toEqual(['old', 'new']);
    });

    it('sends at once also what a widget hands over after the flush of an unload, but not after another flush', async () => {
      const unloading = setup();
      unloading.storage.flushForUnload();
      void unloading.storage.setText('key', 'the last words');
      expect(unloading.sent()).toEqual(['old', 'new', 'the last words']);
      const other = setup();
      other.storage.flushWrites();
      void other.storage.setText('key', 'the last words');
      expect(other.sent()).toEqual(['old', 'new']);
    });

    it('does not write the older text again when only that one failed', async () => {
      const { raw, writes, storage, isDone, onError, sent } = setup();
      storage.flushWrites();
      writes[0].fail();
      await writes[1].finish();
      await jest.runAllTimersAsync();
      expect(sent()).toEqual(['old', 'new']);
      expect(await raw.getText('key')).toBe('new');
      expect(isDone).toHaveBeenCalledTimes(1);
      expect(onError).not.toHaveBeenCalled();
    });

    it('tries the newest text again when that one failed', async () => {
      const { raw, writes, storage, isDone, onError, sent } = setup();
      storage.flushWrites();
      await writes[0].finish();
      writes[1].fail();
      await jest.advanceTimersByTimeAsync(5000);
      expect(onError).toHaveBeenCalledTimes(1);
      expect(sent()).toEqual(['old', 'new', 'new']);
      await writes[2].finish();
      await jest.runAllTimersAsync();
      expect(isDone).toHaveBeenCalledTimes(1);
      expect(await raw.getText('key')).toBe('new');
    });

    it('keeps a text that comes after the flush for the next write', async () => {
      const { raw, writes, storage, sent } = setup();
      storage.flushWrites();
      void storage.setText('key', 'newest');
      await writes[0].finish();
      await jest.runAllTimersAsync();
      expect(sent()).toEqual(['old', 'new']);
      await writes[1].finish();
      await jest.runAllTimersAsync();
      expect(sent()).toEqual(['old', 'new', 'newest']);
      await writes[2].finish();
      expect(await raw.getText('key')).toBe('newest');
    });

    it.each(['deleteItem', 'clear'] as const)('brings nothing back after %s, whether the writes end well or not', async operation => {
      const { raw, writes, storage, isDone, sent } = setup();
      storage.flushWrites();
      await writes[0].finish();
      const erased = operation === 'clear' ? storage.clear() : storage.deleteItem('key');
      writes[1].fail();
      await erased;
      await jest.runAllTimersAsync();
      storage.flushWrites();
      expect(sent()).toEqual(['old', 'new']);
      expect(isDone).toHaveBeenCalledTimes(1);
      expect(await raw.getText('key')).toBeUndefined();
      expect(await storage.getText('key')).toBeUndefined();
    });
  });

  it.each(['deleteItem', 'clear'] as const)('settles pending promises and cancels retries on %s', async operation => {
    const setText = jest.fn().mockRejectedValue(new Error('full'));
    const storage = withWriteRetry({ ...createInMemoryDataStorage(), setText }, jest.fn());
    const done = storage.setText('key', 'pending');
    await jest.advanceTimersByTimeAsync(0);
    if (operation === 'clear') {
      await storage.clear();
    } else {
      await storage.deleteItem('key');
    }
    await done;
    await jest.runAllTimersAsync();
    expect(setText).toHaveBeenCalledTimes(1);
    expect(await storage.getText('key')).toBeUndefined();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('does not resurrect an in-flight failure after clear', async () => {
    let fail!: (error: Error) => void;
    const setText = jest.fn(() => new Promise<void>((_resolve, reject) => { fail = reject; }));
    const storage = withWriteRetry({ ...createInMemoryDataStorage(), setText }, jest.fn());
    const done = storage.setText('key', 'old');
    await storage.clear();
    await done;
    fail(new Error('full'));
    await jest.runAllTimersAsync();
    expect(setText).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('routes JSON writes through retry and calls the adapter before the next read', async () => {
    const raw = createInMemoryDataStorage();
    const setText = jest.fn(raw.setText);
    const storage = withJson(withWriteRetry(setTextOnlyIfChanged({ ...raw, setText }), jest.fn()));
    const done = storage.setJson('key', { value: 1 });
    expect(setText).toHaveBeenCalledWith('key', '{"value":1}');
    expect(await storage.getJson('key')).toEqual({ value: 1 });
    await done;
    await storage.setJson('key', { value: 1 });
    expect(setText).toHaveBeenCalledTimes(1);
  });

  it('observes synchronous adapter failures and retries without rejecting fire-and-forget saves', async () => {
    const raw = createInMemoryDataStorage();
    const setText = jest.fn().mockImplementationOnce(() => { throw new Error('offline'); }).mockImplementation(raw.setText);
    const onError = jest.fn();
    const storage = withWriteRetry({ ...raw, setText }, onError);
    const done = storage.setText('key', 'value');
    await jest.runAllTimersAsync();
    await done;
    expect(onError).toHaveBeenCalledTimes(1);
    expect(await raw.getText('key')).toBe('value');
    expect(jest.getTimerCount()).toBe(0);
  });

  it('reports failed pending persistence to copy callers without waiting for exhausted retries', async () => {
    const raw = createInMemoryDataStorage({ key: 'old' });
    const setText = jest.fn().mockRejectedValue(new Error('full'));
    const storage = withWriteRetry({ ...raw, setText }, jest.fn());
    const done = storage.setText('key', 'new');
    expect(await storage.flushWritesOnce()).toBe(false);
    expect(await raw.getText('key')).toBe('old');
    expect(await storage.getText('key')).toBe('new');
    setText.mockImplementation(raw.setText);
    expect(await storage.flushWritesOnce()).toBe(true);
    await done;
    expect(await raw.getText('key')).toBe('new');
    expect(jest.getTimerCount()).toBe(0);
  });
});

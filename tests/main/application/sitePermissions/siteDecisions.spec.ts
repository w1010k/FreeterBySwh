/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createSiteDecisions, parseSiteDecisions, sitePermissionsKey } from '@/application/sitePermissions/siteDecisions';

const kept = { key: {}, isPersistent: true };
const temp = { key: {}, isPersistent: false };
const site = { origin: 'https://a.test', topOrigin: 'https://a.test' };

async function setup(saved?: unknown) {
  const storage = { getJson: jest.fn(async () => saved), setJson: jest.fn(async () => undefined) };
  const onError = jest.fn();
  return { storage, onError, decisions: await createSiteDecisions(storage, onError) };
}

describe('parseSiteDecisions()', () => {
  it('leaves out every damaged part, so it reads as not decided', () => {
    for (const damaged of [undefined, null, 'x', 5, {}, [null, 1, 'x', {}, { ...site }, { ...site, decisions: 'allow' }]]) {
      expect([...parseSiteDecisions(damaged).values()]).toEqual([]);
    }
    expect([...parseSiteDecisions([
      { ...site, decisions: { camera: 'allow', microphone: 'yes', location: true, gps: 'allow' } },
      { origin: 'https://b.test/path', topOrigin: 'https://b.test', decisions: { camera: 'allow' } },
      { origin: 'file://', topOrigin: 'file://', decisions: { camera: 'allow' } },
      { origin: 'https://c.test', topOrigin: 5, decisions: { camera: 'allow' } }
    ]).values()]).toEqual([{ ...site, decisions: { camera: 'allow' } }]);
  });
});

describe('createSiteDecisions()', () => {
  it('saves a decision and reads it back', async () => {
    const { storage, decisions } = await setup();
    decisions.set(kept, site, ['camera', 'microphone'], 'allow');
    decisions.set(kept, site, ['microphone'], 'block');

    expect(storage.setJson).toHaveBeenLastCalledWith(sitePermissionsKey, [{ ...site, decisions: { camera: 'allow', microphone: 'block' } }]);
    const again = await setup([{ ...site, decisions: { camera: 'allow', microphone: 'block' } }]);
    expect(again.decisions.get({ key: {}, isPersistent: true }, site)).toEqual({ camera: 'allow', microphone: 'block' });
  });

  it('keeps the same site apart when it is embedded in another one', async () => {
    const { decisions } = await setup();
    decisions.set(kept, site, ['camera'], 'allow');

    expect(decisions.get(kept, { origin: 'https://a.test', topOrigin: 'https://evil.test' })).toEqual({});
  });

  it('keeps temporary sessions apart, in memory only', async () => {
    const { storage, decisions } = await setup([{ ...site, decisions: { camera: 'allow' } }]);

    expect(decisions.get(temp, site)).toEqual({});
    decisions.set(temp, site, ['camera'], 'block');
    expect(decisions.get(temp, site)).toEqual({ camera: 'block' });
    expect(decisions.get({ key: {}, isPersistent: false }, site)).toEqual({});
    expect(decisions.get(kept, site)).toEqual({ camera: 'allow' });
    expect(storage.setJson).not.toHaveBeenCalled();
  });

  it('does not save a decision about local files', async () => {
    const { storage, decisions } = await setup();
    const file = { origin: 'file://', topOrigin: 'file://' };
    decisions.set(kept, file, ['camera'], 'allow');

    expect(decisions.get(kept, file)).toEqual({ camera: 'allow' });
    expect(storage.setJson).not.toHaveBeenCalled();
  });

  it('forgets a decision, and lists the decisions of a page with the pages embedded in it', async () => {
    const { storage, decisions } = await setup();
    const embedded = { origin: 'https://b.test', topOrigin: 'https://a.test' };
    decisions.set(kept, site, ['camera'], 'allow');
    decisions.set(kept, embedded, ['location'], 'block');
    decisions.set(kept, { origin: 'https://c.test', topOrigin: 'https://c.test' }, ['camera'], 'allow');

    expect(decisions.listOn(kept, 'https://a.test')).toEqual([{ ...site, decisions: { camera: 'allow' } }, { ...embedded, decisions: { location: 'block' } }]);
    decisions.set(kept, site, ['camera'], null);
    expect(decisions.listOn(kept, 'https://a.test')).toEqual([{ ...embedded, decisions: { location: 'block' } }]);
    expect(storage.setJson).toHaveBeenCalledTimes(4);
  });

  it('does not overwrite a file it could not read', async () => {
    const storage = { getJson: jest.fn(async () => { throw new Error('locked'); }), setJson: jest.fn(async () => undefined) };
    const onError = jest.fn();
    const decisions = await createSiteDecisions(storage, onError);
    decisions.set(kept, site, ['camera'], 'allow');

    expect(onError).toHaveBeenCalledTimes(1);
    expect(decisions.get(kept, site)).toEqual({ camera: 'allow' });
    expect(storage.setJson).not.toHaveBeenCalled();
  });
});

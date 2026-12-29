/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ObjectManager } from '@common/base/objectManager';
import { DataStorageRenderer } from '@/application/interfaces/dataStorage';
import { fixtureWidgetA } from '@tests/base/fixtures/widget';
import { createCloneWidgetSubCase } from '@/application/useCases/widget/subs/cloneWidget';
import { Widget } from '@/base/widget';

function setup() {
  const widgetDataStorageManagerMock: ObjectManager<DataStorageRenderer> = {
    copyObjectData: jest.fn().mockResolvedValue(true),
    getObject: jest.fn(),
  };
  const idGeneratorMock = jest.fn().mockImplementation(() => 'SOME-ID');
  const cloneWidgetSubCase = createCloneWidgetSubCase({
    widgetDataStorageManager: widgetDataStorageManagerMock,
    idGenerator: idGeneratorMock
  });

  return {
    cloneWidgetSubCase,
    widgetDataStorageManagerMock,
    idGeneratorMock
  }
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('cloneWidgetSubCase()', () => {
  it('does not copy the exposed API: it belongs to the mounted original', async () => {
    const { cloneWidgetSubCase } = setup();
    const clone = await cloneWidgetSubCase(fixtureWidgetA({ exposedApi: { note: {} } }));
    expect(clone).not.toHaveProperty('exposedApi');
  });

  it('should create a widget clone with a new id in the entities state', async () => {
    const widget = fixtureWidgetA();
    const widgetClone: Widget = {
      ...widget,
      id: widget.id + 'CLONE'
    }
    const {
      cloneWidgetSubCase,
      idGeneratorMock
    } = setup()
    idGeneratorMock.mockImplementationOnce(() => widgetClone.id)

    const gotWgt = await cloneWidgetSubCase(widget);

    expect(gotWgt).toEqual(widgetClone);
  })

  it('should call widgetDataStorageManager\'s copyObjectData with right args', async () => {
    const widget = fixtureWidgetA();
    const widgetClone: Widget = {
      ...widget,
      id: widget.id + 'CLONE'
    }
    const {
      cloneWidgetSubCase,
      idGeneratorMock,
      widgetDataStorageManagerMock
    } = setup()
    idGeneratorMock.mockImplementationOnce(() => widgetClone.id)

    await cloneWidgetSubCase(widget);

    expect(widgetDataStorageManagerMock.copyObjectData).toHaveBeenCalledTimes(1);
    expect(widgetDataStorageManagerMock.copyObjectData).toHaveBeenCalledWith(widget.id, widgetClone.id);
  })
})


describe('failed widget data copy', () => {
  it.each(['false', 'reject'])('should reject a %s copy without returning an empty clone', async failure => {
    const { cloneWidgetSubCase, widgetDataStorageManagerMock } = setup();
    const copy = jest.mocked(widgetDataStorageManagerMock.copyObjectData);
    if (failure === 'false') {
      copy.mockResolvedValueOnce(false);
    } else {
      copy.mockRejectedValueOnce(new Error('Disk unavailable'));
    }
    const clear = jest.fn();
    jest.mocked(widgetDataStorageManagerMock.getObject).mockResolvedValue({ clear } as unknown as DataStorageRenderer);
    await expect(cloneWidgetSubCase(fixtureWidgetA())).rejects.toThrow();
    expect(jest.mocked(widgetDataStorageManagerMock.getObject).mock.calls).toEqual([['SOME-ID']]);
    expect(clear).toHaveBeenCalledTimes(1);
  });
});

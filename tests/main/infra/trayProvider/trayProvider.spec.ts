/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createTrayProvider } from '@/infra/trayProvider/trayProvider';

const mockTray = { setToolTip: jest.fn(), setImage: jest.fn(), setContextMenu: jest.fn(), on: jest.fn(), removeListener: jest.fn(), destroy: jest.fn() };
const mockScreen = { scaleFactor: 1, onChanged: [] as (() => void)[] };

jest.mock('electron', () => {
  const image = (bitmap: Buffer, width: number) => ({
    width,
    toBitmap: () => bitmap,
    resize: ({ width: to }: { width: number }) => image(Buffer.alloc(to * to * 4), to)
  });
  return {
    __esModule: true,
    default: {
      Tray: function Tray() { return mockTray; },
      nativeImage: {
        createFromPath: () => image(Buffer.alloc(32 * 32 * 4), 32),
        createFromBitmap: (bitmap: Buffer, { width }: { width: number }) => image(bitmap, width)
      },
      screen: {
        getPrimaryDisplay: () => ({ scaleFactor: mockScreen.scaleFactor }),
        on: (_event: string, fn: () => void) => { mockScreen.onChanged.push(fn); }
      }
    }
  };
});

const realPlatform = process.platform;
const setPlatform = (value: string) => Object.defineProperty(process, 'platform', { value });
const badge = { label: '3 unread', urgent: false };

describe('trayProvider unread', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(mockScreen, { scaleFactor: 1, onChanged: [] });
  });
  afterEach(() => setPlatform(realPlatform));

  it('says the number in the tooltip and goes back to the plain icon when all is read', () => {
    setPlatform('win32');
    const { setUnread } = createTrayProvider('16.png');

    setUnread(badge);
    expect(mockTray.setImage).toHaveBeenLastCalledWith(expect.objectContaining({ width: 16 }));
    expect(mockTray.setToolTip).toHaveBeenLastCalledWith('AceDeck - 3 unread');
    setUnread(null);
    expect(mockTray.setImage).toHaveBeenLastCalledWith('16.png');
    expect(mockTray.setToolTip).toHaveBeenLastCalledWith('AceDeck');
  })

  it('does not draw on an icon that is gone when the displays change during the quit', () => {
    setPlatform('win32');
    const { setUnread, destroy } = createTrayProvider('16.png');
    setUnread(badge);
    destroy();
    expect(mockTray.destroy).toHaveBeenCalledTimes(1);
    mockTray.setImage.mockClear();
    mockScreen.onChanged.forEach(fn => fn());
    expect(mockTray.setImage).not.toHaveBeenCalled();
  })

  it('is red for a mention and blue again after it is read', () => {
    setPlatform('win32');
    const { setUnread } = createTrayProvider('16.png');
    const dot = () => {
      const at = (11 * 16 + 11) * 4;
      return [...mockTray.setImage.mock.lastCall[0].toBitmap().subarray(at, at + 4)];
    };

    setUnread({ label: '3 unread, some for you', urgent: true });
    expect(dot()).toEqual([0x38, 0x34, 0xE8, 255]);
    setUnread(badge);
    expect(dot()).toEqual([0xE6, 0x8A, 0x1E, 255]);
  })

  it('draws the icon in the size of the display, also after its scale changes', () => {
    setPlatform('win32');
    mockScreen.scaleFactor = 1.25;
    const { setUnread } = createTrayProvider('16.png');
    mockScreen.onChanged.forEach(fn => fn());
    expect(mockTray.setImage).not.toHaveBeenCalled();

    setUnread(badge);
    expect(mockTray.setImage).toHaveBeenLastCalledWith(expect.objectContaining({ width: 20 }));
    mockScreen.scaleFactor = 1.5;
    mockScreen.onChanged.forEach(fn => fn());
    expect(mockTray.setImage).toHaveBeenLastCalledWith(expect.objectContaining({ width: 24 }));
  })

  it.each(['darwin', 'linux'])('leaves the tray alone on %s', platform => {
    setPlatform(platform);
    createTrayProvider('16.png').setUnread(badge);
    expect(mockTray.setImage).not.toHaveBeenCalled();
    expect(mockTray.setToolTip.mock.calls).toEqual([['AceDeck']]);
  })
})

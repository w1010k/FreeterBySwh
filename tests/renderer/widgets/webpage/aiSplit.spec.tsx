/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { AiSplit } from '@/widgets/webpage/aiSplit';
import { WidgetApi } from '@/widgets/appModules';

async function setup(stored?: unknown) {
  const setJson = jest.fn(async () => undefined);
  const dataStorage = { getJson: async () => stored, setJson } as unknown as WidgetApi['dataStorage'];
  const view = (isOpen: boolean) => <AiSplit widgetApi={{ dataStorage }} isPreview={false} panel={isOpen && <i>panel</i>}><b>page</b></AiSplit>;
  const { rerender } = render(view(false));
  await act(async () => undefined);
  return { setJson, open: (isOpen: boolean) => rerender(view(isOpen)) };
}
const separator = () => screen.getByRole('separator');
const shownWidth = () => Number(separator().getAttribute('aria-valuenow'));

describe('<AiSplit />', () => {
  it('leaves the pages where they are when the panel opens and closes', async () => {
    const { open } = await setup();
    const page = screen.getByText('page');
    expect(screen.queryByRole('separator')).not.toBeInTheDocument();
    open(true);
    expect(screen.getByText('page')).toBe(page);
    open(false);
    expect(screen.getByText('page')).toBe(page);
  });

  it('keeps the width, within its limits', async () => {
    const { open, setJson } = await setup(5000);
    open(true);
    expect(shownWidth()).toBe(900);
    fireEvent.keyDown(separator(), { key: 'ArrowRight' });
    expect(shownWidth()).toBe(880);
    await act(async () => undefined);
    expect(setJson).toHaveBeenCalledWith('aiPanelWidth', 880);
  });

  it('stores the width once, at the end of a drag', async () => {
    const { open, setJson } = await setup();
    open(true);
    Object.defineProperty(separator().parentElement, 'offsetWidth', { value: 340 });
    fireEvent.mouseDown(separator(), { clientX: 500 });
    fireEvent.mouseMove(window, { clientX: 480, buttons: 1 });
    fireEvent.mouseMove(window, { clientX: 440, buttons: 1 });
    expect(shownWidth()).toBe(400);
    expect(setJson).not.toHaveBeenCalled();
    fireEvent.mouseUp(window);
    fireEvent.mouseMove(window, { clientX: 300, buttons: 1 });
    await act(async () => undefined);
    expect(setJson.mock.calls).toEqual([['aiPanelWidth', 400]]);
  });
});

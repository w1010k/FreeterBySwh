/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createSettingsState, getTabDups, renamedTab, settingsEditorComp, withMovedTab, withTabChanged } from '@/widgets/webpage/settings';
import { actionPresets } from '@/widgets/webpage/actionPresets';
import { act, screen } from '@testing-library/react';
import { setupSettingsSut } from '@tests/widgets/setupSut'
import { fixtureSettings } from './fixtures';

jest.useFakeTimers()

describe('Webpage Widget Settings', () => {
  it('should fill inputs with right values', () => {
    const settings = fixtureSettings({ url: 'https://www.url.com/', sessionScope: 'wgt', sessionPersist: 'temp', autoReload: 3600 });
    setupSettingsSut(settingsEditorComp, settings);

    expect(screen.getByRole('textbox', { name: /url/i })).toHaveValue(settings.url);
    expect(screen.getByRole('combobox', { name: /session scope/i })).toHaveValue(settings.sessionScope);
    expect(screen.getByRole('combobox', { name: /session persistence/i })).toHaveValue(settings.sessionPersist);
    expect(screen.getByRole('combobox', { name: /Auto-Reload/i })).toHaveValue(settings.autoReload.toString());
  })

  it('should allow to update "sessionScope" setting with an option select', async () => {
    const settings = fixtureSettings({ sessionScope: 'wgt' });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });
    const select = screen.getByRole('combobox', { name: /session scope/i })

    await user.selectOptions(select, 'wfl');

    expect(getSettings()).toEqual({
      ...settings,
      sessionScope: 'wfl'
    });
  })

  it('should allow to update "sessionPersist" setting with an option select', async () => {
    const settings = fixtureSettings({ sessionPersist: 'persist' });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });
    const select = screen.getByRole('combobox', { name: /session persistence/i })

    await user.selectOptions(select, 'temp');

    expect(getSettings()).toEqual({
      ...settings,
      sessionPersist: 'temp'
    });
  })

  it('should allow to update "autoReload" setting with an option select', async () => {
    const settings = fixtureSettings({ autoReload: 10 });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });
    const select = screen.getByRole('combobox', { name: /Auto-Reload/i })

    await user.selectOptions(select, '0');

    expect(getSettings()).toEqual({
      ...settings,
      autoReload: 0
    });

    await user.selectOptions(select, '300');

    expect(getSettings()).toEqual({
      ...settings,
      autoReload: 300
    });
  })

  it('should allow to update "url" setting with a debounced (3s) text input', async () => {
    const url1 = 'https:';
    const url2 = '//url';
    const url3 = '.com'
    const settings = fixtureSettings({ url: '' });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });
    const input = screen.getByRole('textbox', { name: /url/i })

    await user.type(input, url1);

    act(() => jest.advanceTimersByTime(2000));
    expect(getSettings()).toEqual(settings);

    await user.type(input, url2);

    act(() => jest.advanceTimersByTime(2000));
    expect(getSettings()).toEqual(settings);

    await user.type(input, url3);

    act(() => jest.advanceTimersByTime(3000));
    expect(getSettings()).toEqual({
      ...settings,
      url: url1 + url2 + url3
    });
  })
  it('should immediately update "url" setting on input blur', async () => {
    const url = 'https://url.com';
    const settings = fixtureSettings({ url: '' });
    const { fireEvent, userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });
    const input = screen.getByRole('textbox', { name: /url/i })

    await user.type(input, url);
    expect(getSettings()).toEqual(settings);

    fireEvent.blur(input);
    expect(getSettings()).toEqual({
      ...settings,
      url
    });
  })

  it('should fill a url and a name input per tab', () => {
    const settings = fixtureSettings({ tabs: [{ url: 'https://a/', name: 'A' }, { url: 'https://b/', name: '' }] });
    setupSettingsSut(settingsEditorComp, settings);

    const urlInputs = screen.getAllByRole('textbox', { name: /tab url/i });
    expect(urlInputs[0]).toHaveValue('https://a/');
    expect(urlInputs[1]).toHaveValue('https://b/');
    expect(screen.getByRole('textbox', { name: /tab name 1/i })).toHaveValue('A');
    expect(screen.getByRole('textbox', { name: /tab name 2/i })).toHaveValue('');
  })

  it('should add and delete tab rows, updating the setting immediately', async () => {
    const settings = fixtureSettings({ tabs: [{ url: 'https://a/', name: '' }] });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getByRole('button', { name: /add tab/i }));
    expect(getSettings()).toEqual({
      ...settings,
      tabs: [{ url: 'https://a/', name: '', titleMode: 'page' }, { url: '', name: '', titleMode: 'page' }]
    });

    await user.click(screen.getAllByRole('button', { name: /delete tab/i })[0]);
    expect(getSettings()).toEqual({
      ...settings,
      tabs: [{ url: '', name: '', titleMode: 'page' }]
    });
  })

  it('should move tab rows up and down, updating the setting immediately', async () => {
    const a = { url: 'https://a/', name: 'A', titleMode: 'custom' } as const;
    const b = { url: 'https://b/', name: '', titleMode: 'page' } as const;
    const c = { url: 'https://c/', name: 'C', titleMode: 'icon' } as const;
    const settings = fixtureSettings({ tabs: [a, b, c] });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getAllByRole('button', { name: /move down/i })[0]);
    expect(getSettings()).toEqual({ ...settings, tabs: [b, a, c] });

    await user.click(screen.getAllByRole('button', { name: /move up/i })[2]);
    expect(getSettings()).toEqual({ ...settings, tabs: [b, c, a] });
  })

  it('should show the title mode of tabs saved before the setting by their name', () => {
    setupSettingsSut(settingsEditorComp, fixtureSettings({ tabs: [{ url: 'https://a/', name: 'A' }, { url: 'https://b/', name: '' }] }));

    expect(screen.getByRole('combobox', { name: 'Tab Title' })).toHaveDisplayValue('Page Title');
    expect(screen.getByRole('combobox', { name: 'Tab Title 1' })).toHaveDisplayValue('Custom Name');
    expect(screen.getByRole('combobox', { name: 'Tab Title 2' })).toHaveDisplayValue('Page Title');
  })

  it('should change what one tab shows and keep its name', async () => {
    const settings = fixtureSettings({ tabs: [{ url: 'https://a/', name: 'A' }, { url: 'https://b/', name: 'B' }] });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Tab Title 2' }), 'Icon Only');
    expect(getSettings()).toEqual({ ...settings, tabs: [{ ...settings.tabs[0], titleMode: 'custom' }, { ...settings.tabs[1], titleMode: 'icon' }] });
    expect(screen.getByRole('textbox', { name: 'Tab Name 2' })).toBeEnabled();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tab Title' }), 'Icon Only');
    expect(getSettings()).toMatchObject({ urlTitleMode: 'icon' });
  })

  it('should set all tabs at once, keeping a name that was just typed', async () => {
    const settings = fixtureSettings({ tabs: [{ url: 'https://a/', name: 'A' }, { url: 'https://b/', name: '' }] });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });

    await user.type(screen.getByRole('textbox', { name: /tab name 1/i }), '!');
    await user.click(screen.getByRole('button', { name: 'Set all tabs to Icon Only' }));

    expect(getSettings()).toEqual({
      ...settings,
      urlTitleMode: 'icon',
      tabs: [{ url: 'https://a/', name: 'A!', titleMode: 'icon' }, { url: 'https://b/', name: '', titleMode: 'icon' }]
    });
  })

  it('should let a name saved before the title modes be cleared and typed again', async () => {
    const settings = fixtureSettings({ urlName: 'First', tabs: [{ url: 'https://a/', name: 'A' }] });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });

    for (const name of ['Tab Name', 'Tab Name 1']) {
      const input = screen.getByRole('textbox', { name });
      await user.clear(input);
      expect(input).toBeEnabled();
      await user.type(input, 'New');
    }
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tab Title' }), 'Icon Only');
    act(() => { jest.runAllTimers(); });

    expect(getSettings()).toEqual({
      ...settings,
      urlName: 'New',
      urlTitleMode: 'icon',
      tabs: [{ url: 'https://a/', name: 'New', titleMode: 'custom' }]
    });
  })

  it('should update a tab url and name on blur', async () => {
    const settings = fixtureSettings({ tabs: [{ url: '', name: '' }] });
    const { fireEvent, userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });
    const urlInput = screen.getAllByRole('textbox', { name: /tab url/i })[0];
    const nameInput = screen.getByRole('textbox', { name: /tab name 1/i });
    expect(nameInput).toBeDisabled();

    await user.type(urlInput, 'https://a/');
    expect(getSettings()).toEqual(settings);
    fireEvent.blur(urlInput);
    expect(getSettings()).toEqual({ ...settings, tabs: [{ url: 'https://a/', name: '', titleMode: 'page' }] });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Tab Title 1' }), 'Custom Name');
    await user.type(nameInput, 'My Tab');
    fireEvent.blur(nameInput);
    expect(getSettings()).toEqual({ ...settings, tabs: [{ url: 'https://a/', name: 'My Tab', titleMode: 'custom' }] });
  })

  it('should update the "urlName" setting on blur of the tab name input next to the url', async () => {
    const settings = fixtureSettings({ urlName: '', urlTitleMode: 'custom' });
    const { fireEvent, userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });
    const input = screen.getByRole('textbox', { name: /^tab name$/i });

    await user.type(input, 'First');
    expect(getSettings()).toEqual(settings);

    fireEvent.blur(input);
    expect(getSettings()).toEqual({ ...settings, urlName: 'First' });
  })

  it('should add, edit (on blur) and delete custom action rows', async () => {
    const settings = fixtureSettings({ customActions: [] });
    const { fireEvent, userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getByRole('button', { name: /add action/i }));
    expect(getSettings()).toEqual({ ...settings, customActions: [{ id: expect.any(String), name: '', js: '' }] });
    const { id } = getSettings().customActions[0];

    const jsInput = screen.getByRole('textbox', { name: /action js 1/i });
    await user.type(jsInput, 'doStuff()');
    fireEvent.blur(jsInput);
    expect(getSettings()).toEqual({ ...settings, customActions: [{ id, name: '', js: 'doStuff()' }] });

    await user.click(screen.getByRole('button', { name: /delete action/i }));
    expect(getSettings()).toEqual({ ...settings, customActions: [] });
  })

  it('should list the built-in actions with custom actions between AI and Mute', () => {
    const settings = fixtureSettings({ customActions: [{ id: 'a1', name: 'Mine', js: 'x()' }] });
    setupSettingsSut(settingsEditorComp, settings);

    const showBoxes = screen.getAllByRole('checkbox', { name: /^(?!New-Tab)/ });
    expect(showBoxes).toHaveLength(15);
    expect(showBoxes.every(box => (box as HTMLInputElement).checked)).toBe(true);
    const names = showBoxes.map(box => box.getAttribute('aria-label') ?? box.parentElement!.textContent!.trim());
    expect(names.indexOf('Show Action 1')).toBe(names.findIndex(name => name.startsWith('AI')) + 1);
    expect(names.indexOf('Mute or unmute audio')).toBe(names.indexOf('Show Action 1') + 1);
  })

  it('should hide and show a button with its checkbox', async () => {
    const settings = fixtureSettings({});
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getByRole('checkbox', { name: /go back/i }));
    expect(getSettings().actionBar).toEqual({ hidden: ['BACK'], order: [] });

    await user.click(screen.getByRole('checkbox', { name: /go back/i }));
    expect(getSettings().actionBar).toEqual({ hidden: [], order: [] });
  })

  it('should move a row and save the order of the whole list', async () => {
    const settings = fixtureSettings({});
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getAllByRole('button', { name: /move down/i })[0]);
    expect(getSettings().actionBar.order.slice(0, 3)).toEqual(['BACK', 'HOME', 'FORWARD']);
    expect(getSettings().actionBar.order).toHaveLength(14);
    const names = screen.getAllByRole('checkbox', { name: /^(?!New-Tab)/ }).map(box => box.parentElement!.textContent!.trim());
    expect(names.slice(0, 2)).toEqual(['Go Back', 'Go to start page']);
  })

  it('should add a custom action from a preset', async () => {
    const settings = fixtureSettings({});
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });

    const addPreset = screen.getByRole('button', { name: /add preset/i });
    expect(addPreset).toBeDisabled();

    await user.selectOptions(screen.getByRole('combobox', { name: /^preset$/i }), 'Expand All Sections');
    expect(getSettings().customActions).toEqual([]);

    await user.click(addPreset);
    const preset = actionPresets.find(p => p.name === 'Expand All Sections')!;
    expect(getSettings().customActions).toEqual([{ id: expect.any(String), name: preset.name, js: preset.js }]);
    expect(screen.getByRole('combobox', { name: /^preset$/i })).toHaveValue('');
    expect(addPreset).toBeDisabled();
  })

  it('should not toggle a button when the section title is clicked', async () => {
    const settings = fixtureSettings({});
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getByText('Actions'));
    expect(getSettings()).toEqual(settings);
    expect(screen.getByRole('checkbox', { name: 'Go to start page' })).toBeChecked();
  })

  it('should add a custom action after the last custom action when an order is saved', async () => {
    const settings = fixtureSettings({
      customActions: [{ id: 'a1', name: 'Mine', js: 'x()' }],
      actionBar: { hidden: [], order: ['CUSTOM-ACTION-a1', 'HOME'] }
    });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getByRole('button', { name: /add action/i }));
    const newId = 'CUSTOM-ACTION-' + getSettings().customActions[1].id;
    expect(getSettings().actionBar.order.slice(0, 3)).toEqual(['CUSTOM-ACTION-a1', newId, 'HOME']);
  })

  it('should add a custom action before Mute when an order is saved and there is no custom action', async () => {
    const settings = fixtureSettings({ actionBar: { hidden: [], order: ['BACK', 'HOME'] } });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getByRole('button', { name: /add action/i }));
    const { order } = getSettings().actionBar;
    expect(order.indexOf('MUTE')).toBe(order.indexOf('CUSTOM-ACTION-' + getSettings().customActions[0].id) + 1);
  })

  it('should drop a deleted custom action from the saved layout', async () => {
    const settings = fixtureSettings({
      customActions: [{ id: 'a1', name: 'Mine', js: 'x()' }],
      actionBar: { hidden: ['CUSTOM-ACTION-a1', 'HOME'], order: ['CUSTOM-ACTION-a1', 'BACK'] }
    });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getByRole('button', { name: /delete action/i }));
    expect(getSettings().actionBar).toEqual({ hidden: ['HOME'], order: ['BACK'] });
  })

  it('should immediately update "injected css" setting on input type', async () => {
    const css = 'some css';
    const settings = fixtureSettings({ injectedCSS: '' });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });
    const input = screen.getByRole('textbox', { name: /inject css/i })

    await user.type(input, css);
    expect(getSettings()).toEqual({
      ...settings,
      injectedCSS: css
    });
  })

  it('should allow to update "injected js" setting with a debounced (3s) text input', async () => {
    const js1 = 'some';
    const js2 = 'js';
    const js3 = 'code'
    const settings = fixtureSettings({ injectedJS: '' });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });
    const input = screen.getByRole('textbox', { name: /inject js/i })

    await user.type(input, js1);

    act(() => jest.advanceTimersByTime(2000));
    expect(getSettings()).toEqual(settings);

    await user.type(input, js2);

    act(() => jest.advanceTimersByTime(2000));
    expect(getSettings()).toEqual(settings);

    await user.type(input, js3);

    act(() => jest.advanceTimersByTime(3000));
    expect(getSettings()).toEqual({
      ...settings,
      injectedJS: js1 + js2 + js3
    });
  })
  it('should immediately update "injected js" setting on input blur', async () => {
    const js = 'some js';
    const settings = fixtureSettings({ injectedJS: '' });
    const { fireEvent, userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });
    const input = screen.getByRole('textbox', { name: /inject js/i })

    await user.type(input, js);
    expect(getSettings()).toEqual(settings);

    fireEvent.blur(input);
    expect(getSettings()).toEqual({
      ...settings,
      injectedJS: js
    });
  })

  it('should allow to update "user agent" setting with a debounced (3s) text input', async () => {
    const ua1 = 'user';
    const ua2 = 'agent';
    const ua3 = 'line'
    const settings = fixtureSettings({ userAgent: '' });
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });
    const input = screen.getByRole('textbox', { name: /user agent/i })

    await user.type(input, ua1);

    act(() => jest.advanceTimersByTime(2000));
    expect(getSettings()).toEqual(settings);

    await user.type(input, ua2);

    act(() => jest.advanceTimersByTime(2000));
    expect(getSettings()).toEqual(settings);

    await user.type(input, ua3);

    act(() => jest.advanceTimersByTime(3000));
    expect(getSettings()).toEqual({
      ...settings,
      userAgent: ua1 + ua2 + ua3
    });
  })
  it('should immediately update "user agent" setting on input blur', async () => {
    const ua = 'some useragent';
    const settings = fixtureSettings({ userAgent: '' });
    const { fireEvent, userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const user = userEvent.setup({ delay: null });
    const input = screen.getByRole('textbox', { name: /user agent/i })

    await user.type(input, ua);
    expect(getSettings()).toEqual(settings);

    fireEvent.blur(input);
    expect(getSettings()).toEqual({
      ...settings,
      userAgent: ua
    });
  })

  it('should turn on opening new-tab links in a temporary tab', async () => {
    const settings = fixtureSettings({});
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);

    await userEvent.setup({ delay: null }).click(screen.getByRole('checkbox', { name: /new-tab links/i }));

    expect(getSettings()).toEqual({ ...settings, openLinksInTab: true });
    expect(createSettingsState({}).openLinksInTab).toBe(false);
  })

  describe('withMovedTab()', () => {
    const [a, b, c] = ['a', 'b', 'c'].map(id => ({ url: `https://${id}/`, name: id.toUpperCase(), titleMode: 'custom' as const }));
    const settings = fixtureSettings({ url: a.url, urlName: a.name, urlTitleMode: 'icon', tabs: [b, { url: '', name: 'blank' }, c] });

    it('should move the first tab, which is kept in its own fields', () => {
      expect(withMovedTab(settings, 0, 2)).toEqual({
        ...settings, url: b.url, urlName: b.name, urlTitleMode: 'custom', tabs: [c, { ...a, titleMode: 'icon' }, { url: '', name: 'blank' }]
      });
    })

    it('should move a tab to the first place, counting only the tabs with a url', () => {
      expect(withMovedTab(settings, 2, 0)).toEqual({
        ...settings, url: c.url, urlName: c.name, urlTitleMode: 'custom', tabs: [{ ...a, titleMode: 'icon' }, b, { url: '', name: 'blank' }]
      });
    })
  })

  describe('withTabChanged()', () => {
    const b = { url: 'https://b/', name: 'B' };
    const settings = fixtureSettings({ url: 'https://a/', urlName: 'A', urlDup: 2, tabs: [{ url: ' ', name: 'blank' }, b] });

    it('should change the first tab, which is kept in its own fields', () => {
      expect(withTabChanged(settings, 0, { titleMode: 'icon' })).toEqual({ ...settings, urlTitleMode: 'icon' });
    })

    it('should count only the tabs with a url', () => {
      expect(withTabChanged(settings, 1, { name: 'New', titleMode: 'custom' }).tabs).toEqual([
        { url: ' ', name: 'blank' }, { ...b, name: 'New', titleMode: 'custom' }
      ]);
      expect(withTabChanged(settings, 2, { name: 'New' })).toBe(settings);
    })

    it('should turn the unread badge off and on, for the first tab in its own field, and keep it in the saved data', () => {
      const reload = (changed: typeof settings) => createSettingsState(JSON.parse(JSON.stringify(changed)));
      const off = reload(withTabChanged(withTabChanged(settings, 0, { hideUnread: true }), 1, { hideUnread: true }));

      expect(off).toMatchObject({ urlHideUnread: true, tabs: [{}, { hideUnread: true }] });
      expect(withMovedTab(off, 0, 1).tabs[0]).toMatchObject({ url: 'https://a/', hideUnread: true });
      const on = reload(withTabChanged(off, 0, { hideUnread: undefined }));
      expect(on.urlHideUnread).toBeUndefined();
      expect(createSettingsState({ url: 'https://a/', urlHideUnread: 'yes', tabs: [{ url: 'https://b/', hideUnread: 1 }] } as unknown as Parameters<typeof createSettingsState>[0]))
        .toMatchObject({ url: 'https://a/', tabs: [{ url: 'https://b/', name: '' }] });
    })
  })

  describe('renamedTab()', () => {
    it('should show the name, or the page title for an empty name', () => {
      expect(renamedTab(' Mail ', 'custom', 'icon')).toEqual({ name: 'Mail', titleMode: 'custom' });
      expect(renamedTab('  ', 'custom', 'custom')).toEqual({ name: '', titleMode: 'page' });
    })

    it('should keep a tab that shows only its icon that way', () => {
      expect(renamedTab('Mail', 'icon', 'icon')).toEqual({ name: 'Mail', titleMode: 'icon' });
      expect(renamedTab('', 'custom', 'icon')).toEqual({ name: '', titleMode: 'icon' });
    })
  })

  describe('tabs with the same URL', () => {
    const [first, other, second] = [{ url: 'https://a/', name: 'Work' }, { url: 'https://b/', name: '' }, { url: ' https://a/ ', name: 'Personal' }];

    it('should be numbered by their place until one is saved', () => {
      expect(getTabDups([first, other, second, first])).toEqual([0, 0, 1, 2]);
      expect(getTabDups([{ ...first, dup: 2 }, first, { ...second, dup: 2 }])).toEqual([2, 0, 1]);
      expect(getTabDups([{ ...first, dup: 1 }, other])).toEqual([1, 0]);
    })

    it('should drop the saved number and the unread choice when the url is edited', async () => {
      const settings = fixtureSettings({
        url: 'https://a/', urlDup: 1, urlHideUnread: true, tabs: [{ url: 'https://b/', name: '', dup: 2, hideUnread: true }]
      });
      const { userEvent, fireEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
      const user = userEvent.setup({ delay: null });
      const [urlInput, tabInput] = [screen.getByRole('textbox', { name: 'URL' }), screen.getByRole('textbox', { name: 'Tab URL 1' })];

      fireEvent.blur(urlInput);
      fireEvent.blur(tabInput);
      expect(getSettings()).toMatchObject({ urlDup: 1, urlHideUnread: true, tabs: [{ dup: 2, hideUnread: true }] });

      await user.type(urlInput, 'c');
      await user.type(tabInput, 'd');
      fireEvent.blur(tabInput);
      expect(getSettings().url).toBe('https://a/c');
      expect(getSettings().urlDup).toBeUndefined();
      expect(getSettings().urlHideUnread).toBeUndefined();
      expect(getSettings().tabs[0]).toMatchObject({ url: 'https://b/d', dup: undefined, hideUnread: undefined });
    })

    it('should keep their number, and so their login session, when moved past each other', () => {
      const settings = fixtureSettings({ url: first.url, urlName: first.name, tabs: [other, second] });
      const numberOf = ({ url, urlName, urlDup, tabs }: typeof settings) => {
        const all = [{ url, name: urlName, dup: urlDup }, ...tabs];
        return Object.fromEntries(getTabDups(all).map((dup, i) => [all[i].name, dup]));
      };
      const moved = createSettingsState(withMovedTab(settings, 2, 0) as unknown as Parameters<typeof createSettingsState>[0]);

      expect(moved.urlName).toBe('Personal');
      expect(numberOf(moved)).toEqual({ Personal: 1, Work: 0, '': 0 });
      expect(numberOf(withMovedTab(moved, 0, 2))).toEqual({ Personal: 1, Work: 0, '': 0 });
    })
  })

  describe('createSettingsState()', () => {
    it('should keep only known title modes', () => {
      const { urlTitleMode, tabs } = createSettingsState({ url: 'https://a/', urlName: '', urlTitleMode: 'icon', tabs: [
        { url: 'https://b/', name: '', titleMode: 'page' }, { url: 'https://c/', name: '', titleMode: 'big' }
      ] } as unknown as Parameters<typeof createSettingsState>[0]);

      expect(urlTitleMode).toBe('icon');
      expect(tabs).toStrictEqual([{ url: 'https://b/', name: '', titleMode: 'page' }, { url: 'https://c/', name: '' }]);
    })
    it.each([
      [3000000, 0],
      [0.01, 0],
      [Number.NaN, 0],
      [-30, 0],
      [30, 30],
      [3600, 3600],
    ])('keeps autoReload %p as %p (out-of-range values turn auto-reload off)', (input, expected) => {
      expect(createSettingsState({ autoReload: input }).autoReload).toBe(expected);
    });

    it('gives custom actions saved without an id (before the Actions list) a unique id', () => {
      const state = createSettingsState({
        customActions: [{ name: 'A', js: 'a()' }, { id: 'same', name: 'B', js: 'b()' }, { id: 'same', name: 'C', js: 'c()' }]
      } as never);
      const ids = state.customActions.map(a => a.id);
      expect(ids[1]).toBe('same');
      expect(new Set(ids).size).toBe(3);
      expect(ids.every(id => id !== '')).toBe(true);
    })

    it('starts with an empty layout', () => {
      expect(createSettingsState({}).actionBar).toEqual({ hidden: [], order: [] });
    })

    it('drops the ids of custom actions that no longer exist from the layout', () => {
      const state = createSettingsState({
        customActions: [{ id: 'a1', name: 'A', js: 'a()' }],
        actionBar: { hidden: ['CUSTOM-ACTION-gone', 'CUSTOM-ACTION-a1', 'HOME'], order: ['CUSTOM-ACTION-gone', 'BACK', 'CUSTOM-ACTION-a1'] }
      } as never);
      expect(state.actionBar).toEqual({ hidden: ['CUSTOM-ACTION-a1', 'HOME'], order: ['BACK', 'CUSTOM-ACTION-a1'] });
    })
  })
})

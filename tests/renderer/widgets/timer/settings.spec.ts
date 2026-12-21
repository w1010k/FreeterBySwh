/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createSettingsState, settingsEditorComp } from '@/widgets/timer/settings';
import { screen } from '@testing-library/react';
import { setupSettingsSut } from '@tests/widgets/setupSut'
import { fixtureSettings } from './fixtures';
import { glockenspielArpeggioId } from '@/widgets/timer/audio/timer-end';

function setupAudioMock() {
  const load = jest.spyOn(window.Audio.prototype, 'load').mockImplementation(() => { })
  const play = jest.spyOn(window.Audio.prototype, 'play').mockImplementation(() => { })
  const pause = jest.spyOn(window.Audio.prototype, 'pause').mockImplementation(() => { })
  return {
    audioMock: {
      load,
      play,
      pause
    }
  }
}

describe('Timer Widget Settings', () => {
  it('should fill inputs with right values', () => {
    const settings = fixtureSettings({ mins: 50 });
    setupAudioMock();
    setupSettingsSut(settingsEditorComp, settings);

    expect(screen.getByRole('combobox', { name: /^timer$/i })).toHaveValue(settings.mins.toString());
  })

  it('should allow to update "mins" setting with an option select', async () => {
    const settings = fixtureSettings({ mins: 10 });
    setupAudioMock();
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const select = screen.getByRole('combobox', { name: /^timer$/i })

    await userEvent.selectOptions(select, '30');
    expect(getSettings()).toEqual({
      ...settings,
      mins: 30
    });
  })

  it('should allow to toggle the "endDesktop" setting with a checkbox', async () => {
    const settings = fixtureSettings({ endDesktop: false });
    setupAudioMock();
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const checkbox = screen.getByRole('checkbox', { name: /desktop notification/i });

    expect(checkbox).not.toBeChecked();
    await userEvent.click(checkbox);
    expect(getSettings()).toEqual({
      ...settings,
      endDesktop: true
    });
  })

  it('should allow to update "endSound" setting with an option select', async () => {
    const settings = fixtureSettings({ endSound: glockenspielArpeggioId });
    setupAudioMock();
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const select = screen.getByRole('combobox', { name: /^End Sound$/i })

    await userEvent.selectOptions(select, '');
    expect(getSettings()).toEqual({
      ...settings,
      endSound: ''
    });
  })

  it('should allow to update "endSoundVol" setting with an option select', async () => {
    const settings = fixtureSettings({ endSoundVol: 90 });
    setupAudioMock();
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const select = screen.getByRole('combobox', { name: /^End Sound Volume$/i })

    await userEvent.selectOptions(select, '30');
    expect(getSettings()).toEqual({
      ...settings,
      endSoundVol: 30
    });
  })

  it('should save 0% when "endSoundVol" is set to 0%', async () => {
    const settings = fixtureSettings({ endSoundVol: 90 });
    setupAudioMock();
    const { userEvent, getSettings } = setupSettingsSut(settingsEditorComp, settings);
    const select = screen.getByRole('combobox', { name: /^End Sound Volume$/i })

    await userEvent.selectOptions(select, '0');
    expect(getSettings()).toEqual({
      ...settings,
      endSoundVol: 0
    });
  })

  it.each([
    [{ mins: 0, endSoundVol: 150 }, { mins: 25, endSoundVol: 100 }],
    [{ mins: -5, endSoundVol: -10 }, { mins: 25, endSoundVol: 0 }],
    [{ mins: Number.NaN, endSoundVol: Number.NaN }, { mins: 25, endSoundVol: 70 }],
    [{ mins: 1e9, endSoundVol: 50 }, { mins: 25, endSoundVol: 50 }],
    [{ mins: 45, endSoundVol: 30 }, { mins: 45, endSoundVol: 30 }],
  ])('createSettingsState keeps mins and volume in range (%p)', (input, expected) => {
    expect(createSettingsState(input)).toEqual(expect.objectContaining(expected));
  })
})

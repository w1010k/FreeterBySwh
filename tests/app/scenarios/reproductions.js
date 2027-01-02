/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { script } = require('../lib/panel');
const { serve } = require('../lib/site');

/**
 * Defects that were found in 2.8.0-swh.43 and not fixed yet. They check for the right behavior, so each fails while its
 * defect is there. One that is fixed moves to the scenarios.
 */
const switched = {
  keeps: 'the presses of an AI that first moves to an address, when the user goes to another workflow at once: they must arrive',
  limit: 60,
  seed: ({ seed }) => {
    switched.site = serve(() => '<title>Page</title><button id=n onclick="this.textContent = +this.textContent + 1">0</button>');
    seed([{ type: 'webpage', settings: { url: `${switched.site.base}/` } }]);
  },
  run: async ({ check, panel, tab, waitFor, showWorkflow }) => {
    const user = await tab('/');
    const ai = panel();
    await ai.start(script(`await page.goto("${switched.site.base}/"); await page.waitForTimeout(1000); for (let i = 0; i < 5; i++) await page.click("#n"); console.log("pressed five times")`));
    await showWorkflow('Second');
    await waitFor('the AI', () => ai.claude().some(({ out }) => /pressed five times/.test(out ?? '')));
    const count = await user.executeJavaScript('+document.querySelector("#n").textContent');
    check('the page got the five presses that the AI counts as done', count === 5, count);
  }
};

module.exports = { 'switched-at-once': switched };

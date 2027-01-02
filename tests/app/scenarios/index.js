/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * Every app test: `keeps` says what would be lost without it, `limit` is its time in seconds, `seed` writes the data the
 * app starts with, `run` does the work, and `after` looks at what is left when the app is gone. `again` runs in a second start
 * on the same data. The runner reads this file in plain Node, so a scenario gets Electron from its kit.
 */
const scenarios = Object.assign({}, ...[
  'savedData', 'quitAtOnce', 'newTab', 'noteSize', 'aiWork', 'aiOwnTab', 'aiStop', 'aiQuestions', 'aiAttacks',
  'aiRunningPage', 'aiAddresses', 'aiFields', 'aiFrames', 'aiCard', 'aiDrag', 'aiEnter', 'pasteAddress', 'typing'
].map(name => require(`./${name}`)));

/** Done by the real Claude Code of this computer, by hand only: it costs money and takes minutes. */
const accuracyTasks = require('./accuracy');

/** Takes long: for a change of the gate, and before a release. */
const questionSet = require('./questionSet');

/** Known defects that are not fixed yet. */
const reproductions = require('./reproductions');

module.exports = { scenarios, accuracyTasks, questionSet, reproductions };

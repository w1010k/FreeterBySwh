/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { changesField, movesFocus } from '@/infra/webpageAi/gate';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const folder = join(__dirname, '../../../../vendor/ego-browser/src');
const files = (readdirSync(folder, { recursive: true }) as string[]).filter(name => name.endsWith('.ts')).map(name => name.replace(/\\/g, '/'));
const sourceOf = (name: string) => readFileSync(join(folder, name), 'utf8');

describe('the ego-browser SDK', () => {
  it('changes a page from the inside only in the places the gate knows', () => {
    const acts = /dispatchEvent\(|\.(click|submit|requestSubmit)\(\)|\.(value|checked|selected) = /;
    expect(files.filter(name => acts.test(sourceOf(name))).sort()).toEqual(['driver/keyboard.ts', 'driver/page-actions.ts', 'driver/pointer.ts']);
    expect(sourceOf('driver/page-actions.ts').match(/new Event\("change"/g)).toHaveLength(2);
  });

  it('still has the functions the gate waits for', () => {
    const functions = sourceOf('driver/page-actions.ts').match(/function \w+\(/g) ?? [];
    expect(functions.filter(name => changesField.test(name)).sort()).toEqual(['function fillPreparation(', 'function selectOptionsForAction(']);
    expect(functions.filter(name => movesFocus.test(name))).toEqual(['function focusElementForAction(']);
  });
});

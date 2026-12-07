import { describe, expect, test, vi } from 'vitest';

import type { Commands } from './store';

import { BINDINGS, createKeymap } from './keymap';
import { createWorkspace } from './store';

const press = (code: string, mods: Partial<Record<'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey', boolean>> = {}) =>
  new KeyboardEvent('keydown', { code, ...mods });

describe('keymap', () => {
  test('every binding has a modifier and names a real command', () => {
    const { commands } = createWorkspace();
    for (const binding of BINDINGS) {
      expect(binding.chord).toMatch(/^Mod\+/u);
      expect(typeof commands[binding.command]).toBe('function');
    }
  });

  test('no two bindings share a chord', () => {
    const chords = BINDINGS.map((binding) => binding.chord);
    expect(new Set(chords).size).toBe(chords.length);
  });

  test('matches on the physical key and the exact modifiers', () => {
    const keymap = createKeymap('Alt');
    expect(keymap.match(press('KeyH', { altKey: true }))?.args).toEqual([-1]);
    expect(keymap.match(press('KeyH'))).toBeUndefined();
    expect(keymap.match(press('KeyH', { altKey: true, ctrlKey: true }))?.command).toBe('moveColumn');
    expect(keymap.match(press('KeyH', { altKey: true, shiftKey: true }))?.args).toEqual(['left']);
    expect(keymap.match(press('Digit3', { altKey: true }))?.args).toEqual([2]);
    expect(keymap.match(press('ArrowDown', { altKey: true }))?.command).toBe('focusWorkspace');
  });

  test('Mod can be another modifier', () => {
    const keymap = createKeymap('Meta');
    expect(keymap.match(press('KeyW', { metaKey: true }))?.args).toEqual(['browser']);
    expect(keymap.match(press('KeyW', { altKey: true }))).toBeUndefined();
  });

  test('runs the bound command with its arguments', () => {
    const keymap = createKeymap('Alt');
    const openPane = vi.fn();
    const binding = keymap.match(press('KeyW', { altKey: true }))!;
    keymap.run(binding, { openPane } as unknown as Commands);
    expect(openPane).toHaveBeenCalledWith('browser');
  });
});

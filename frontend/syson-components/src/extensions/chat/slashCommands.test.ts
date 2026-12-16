/*******************************************************************************
 * Copyright (c) 2026 micro1.
 * This program and the accompanying materials
 * are made available under the terms of the Eclipse Public License v2.0
 * which accompanies this distribution, and is available at
 * https://www.eclipse.org/legal/epl-2.0/
 *
 * SPDX-License-Identifier: EPL-2.0
 *
 * Contributors:
 *     micro1 - initial API and implementation
 *******************************************************************************/
import { describe, expect, it } from 'vitest';
import { describe, expect, it } from 'vitest';
import { argumentHint, matchingCommands, typedCommand } from './slashCommands';
import { SlashCommand } from './ChatView.types';

const commands: SlashCommand[] = [
  { name: 'new-model', args: '<name> [--no-task]', description: 'New model' },
  { name: 'fork-model', args: '<name> [<tag or commit>] [--no-task]', description: 'Fork' },
  { name: 'sysml:model', args: '[model name] [focus]', description: 'Model' },
];

describe('matchingCommands', () => {
  it('lists every command for a lone slash', () => {
    expect(matchingCommands('/', commands).map((c) => c.name)).toEqual(['new-model', 'fork-model', 'sysml:model']);
  });
  it('puts names that start with the text first, then names that contain it', () => {
    expect(matchingCommands('/s', commands).map((c) => c.name)).toEqual(['sysml:model']);
    expect(matchingCommands('/mod', commands).map((c) => c.name)).toEqual(['new-model', 'fork-model', 'sysml:model']);
    expect(matchingCommands('/fo', commands).map((c) => c.name)).toEqual(['fork-model']);
  });
  it('offers nothing once a space is typed, or for text that is not a command', () => {
    expect(matchingCommands('/new-model ', commands)).toEqual([]);
    expect(matchingCommands('hello /new', commands)).toEqual([]);
  });
});

describe('typedCommand and argumentHint', () => {
  const fork = commands[1] as SlashCommand;
  it('finds the command once its name is typed', () => {
    expect(typedCommand('/fork-model', commands)?.name).toBe('fork-model');
    expect(typedCommand('/fork-model my_fork', commands)?.name).toBe('fork-model');
    expect(typedCommand('/fork', commands)).toBeNull();
  });
  it('points at the argument being typed', () => {
    expect(argumentHint('/fork-model', fork)).toEqual({
      parts: ['<name>', '[<tag or commit>]', '[--no-task]'],
      current: 0,
    });
    expect(argumentHint('/fork-model ', fork).current).toBe(0);
    expect(argumentHint('/fork-model my_f', fork).current).toBe(0);
    expect(argumentHint('/fork-model my_fork ', fork).current).toBe(1);
    expect(argumentHint('/fork-model my_fork baseline --no-task ', fork).current).toBe(-1);
  });
});

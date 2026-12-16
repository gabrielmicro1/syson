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

import { SlashCommand } from './ChatView.types';

/**
 * The commands to offer while the engineer types the name of one: the input is "/" and part of a name, with no space
 * yet. Names that start with what was typed come first, then names that contain it.
 */
export const matchingCommands = (input: string, commands: SlashCommand[]): SlashCommand[] => {
  const typed = /^\/(\S*)$/.exec(input);
  if (!typed) {
    return [];
  }
  const query = (typed[1] ?? '').toLowerCase();
  const starts = commands.filter((command) => command.name.toLowerCase().startsWith(query));
  const contains = commands.filter(
    (command) => !command.name.toLowerCase().startsWith(query) && command.name.toLowerCase().includes(query)
  );
  return [...starts, ...contains];
};

/** The command the input starts with ("/name" then a space, or exactly "/name"), if it is a known one. */
export const typedCommand = (input: string, commands: SlashCommand[]): SlashCommand | null => {
  const typed = /^\/(\S+)(\s|$)/.exec(input);
  return typed ? commands.find((command) => command.name === typed[1]) ?? null : null;
};

export interface ArgumentHint {
  /** The arguments of the command, `<required>` and `[optional]`, in order. */
  parts: string[];
  /** The part being typed now, or -1 when all are filled. */
  current: number;
}

/** Which argument of the command the engineer is typing, from the words after the command name. */
export const argumentHint = (input: string, command: SlashCommand): ArgumentHint => {
  const parts = command.args.match(/<[^>]+>|\[[^\]]+\]/g) ?? [];
  const words = input
    .replace(/^\/\S+/, '')
    .split(/\s+/)
    .filter(Boolean);
  const typing = /\s$/.test(input) || words.length === 0 ? words.length : words.length - 1;
  const current = /\s/.test(input) ? typing : 0;
  return { parts, current: current < parts.length ? current : -1 };
};

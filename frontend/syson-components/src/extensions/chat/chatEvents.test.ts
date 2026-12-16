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
import { applyChatEvent, initialChatState } from './chatEvents';
import { ChatBridgeEvent } from './ChatView.types';

const fold = (events: ChatBridgeEvent[]) => events.reduce(applyChatEvent, initialChatState);

describe('applyChatEvent', () => {
  it('grows a draft from deltas and replaces it with the final text', () => {
    const state = fold([
      { kind: 'user', text: 'hi' },
      { kind: 'status', state: 'running' },
      { kind: 'delta', text: 'Hel' },
      { kind: 'delta', text: 'lo' },
    ]);
    expect(state.draft).toBe('Hello');
    expect(state.busy).toBe(true);

    const done = [
      { kind: 'text', text: 'Hello' },
      { kind: 'done', seconds: 1, denied: [] },
      { kind: 'status', state: 'idle' },
    ].reduce(applyChatEvent, state);
    expect(done.draft).toBe('');
    expect(done.busy).toBe(false);
    expect(done.entries).toEqual([
      { kind: 'user', text: 'hi', received: true },
      { kind: 'assistant', text: 'Hello' },
    ]);
  });

  it('shows tools and refused tools', () => {
    const state = fold([
      { kind: 'tool', name: 'Grep', detail: 'part def' },
      { kind: 'done', seconds: 2, denied: ['Edit', 'Edit'] },
    ]);
    expect(state.entries).toEqual([
      { kind: 'tool', text: 'Grep part def' },
      { kind: 'error', text: 'Not allowed here: Edit' },
    ]);
  });

  it('adds an uploaded walkthrough and the names SysON did not find', () => {
    const state = fold([{ kind: 'walkthrough', title: 'Stop signal', steps: 2, notFound: ['A::b'] }]);
    expect(state.entries).toEqual([
      { kind: 'walkthrough', text: 'Stop signal', steps: 2 },
      { kind: 'error', text: 'Not found in SysON: A::b' },
    ]);
  });

  it('tracks a permission request until it is answered', () => {
    const state = fold([
      { kind: 'permission', id: 'p1', tool: 'Edit', detail: 'Model.sysml', preview: '+ doc', canAllowEdits: true },
      { kind: 'permission_result', id: 'p1', allowed: false },
      { kind: 'mode', mode: 'plan' },
      { kind: 'commit', sha: 'abc123', files: ['Model.sysml'] },
    ]);
    expect(state.entries[0]?.permission?.state).toBe('denied');
    expect(state.mode).toBe('plan');
    expect(state.entries[1]).toEqual({ kind: 'commit', text: 'Saved as commit abc123', files: ['Model.sysml'] });
  });

  it('replaces everything with a history event', () => {
    const state = fold([
      { kind: 'user', text: 'old' },
      { kind: 'history', events: [{ kind: 'user', text: 'new' }], busy: true },
    ]);
    expect(state.entries).toEqual([{ kind: 'user', text: 'new', received: true }]);
    expect(state.busy).toBe(true);
  });

  it('marks a message sent, then received when Claude starts on it', () => {
    let state = applyChatEvent(initialChatState, { kind: 'user', id: 'm1', text: 'hi' });
    expect(state.entries[0]).toMatchObject({ id: 'm1', received: false });
    state = applyChatEvent(state, { kind: 'received', id: 'm1' });
    expect(state.entries[0]).toMatchObject({ id: 'm1', received: true });
  });

  it('lists the pages a turn wrote', () => {
    const state = applyChatEvent(initialChatState, { kind: 'pages', files: ['models/m/outputs/a_scope.html'] });
    expect(state.entries).toEqual([{ kind: 'pages', text: 'Pages', files: ['models/m/outputs/a_scope.html'] }]);
  });
});

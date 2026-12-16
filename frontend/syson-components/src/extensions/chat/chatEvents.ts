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

import { ChatBridgeEvent, ChatEntry, ChatState } from './ChatView.types';

export const initialChatState: ChatState = {
  entries: [],
  draft: '',
  busy: false,
  mode: 'ask',
  fileToken: '',
  links: { bundle: false, taskReview: null },
};

/**
 * Folds one event of the local bridge into the conversation shown by the panel.
 *
 * Streamed text deltas grow a draft answer; the final text of the turn replaces it. A history event (sent when the panel
 * connects or the conversation is reset) replaces everything.
 */
export const applyChatEvent = (state: ChatState, event: ChatBridgeEvent): ChatState => {
  switch (event.kind) {
    case 'history': {
      const replayed = event.events.reduce(applyChatEvent, initialChatState);
      return {
        ...replayed,
        draft: '',
        busy: event.busy,
        mode: event.mode ?? replayed.mode,
        fileToken: event.fileToken ?? state.fileToken,
        links: event.links ?? state.links,
      };
    }
    case 'delta':
      return { ...state, draft: state.draft + event.text };
    case 'text':
      return { ...state, draft: '', entries: [...state.entries, { kind: 'assistant', text: event.text }] };
    case 'user':
      return {
        ...state,
        entries: [...state.entries, { kind: 'user', text: event.text, id: event.id, received: !event.id }],
      };
    case 'received':
      return {
        ...state,
        entries: state.entries.map((entry) => (entry.id === event.id ? { ...entry, received: true } : entry)),
      };
    case 'tool':
      return {
        ...state,
        entries: [
          ...state.entries,
          { kind: 'tool', text: event.detail ? `${event.name} ${event.detail}` : event.name },
        ],
      };
    case 'error':
      return { ...state, draft: '', entries: [...state.entries, { kind: 'error', text: event.text }] };
    case 'done': {
      const entries: ChatEntry[] = [...state.entries];
      if (event.denied.length > 0) {
        entries.push({ kind: 'error', text: `Not allowed here: ${Array.from(new Set(event.denied)).join(', ')}` });
      }
      return { ...state, draft: '', entries };
    }
    case 'walkthrough': {
      const entries: ChatEntry[] = [...state.entries, { kind: 'walkthrough', text: event.title, steps: event.steps }];
      if (event.notFound.length > 0) {
        entries.push({ kind: 'error', text: `Not found in SysON: ${event.notFound.join(', ')}` });
      }
      return { ...state, entries };
    }
    case 'mode':
      return { ...state, mode: event.mode };
    case 'commit':
      return {
        ...state,
        entries: [...state.entries, { kind: 'commit', text: `Saved as commit ${event.sha}`, files: event.files }],
      };
    case 'pages':
      return { ...state, entries: [...state.entries, { kind: 'pages', text: 'Pages', files: event.files }] };
    case 'permission':
      return {
        ...state,
        entries: [
          ...state.entries,
          {
            kind: 'permission',
            text: event.tool,
            permission: {
              id: event.id,
              detail: event.detail,
              preview: event.preview,
              canAllowEdits: event.canAllowEdits,
              state: 'pending',
            },
          },
        ],
      };
    case 'plan':
      return {
        ...state,
        entries: [
          ...state.entries,
          {
            kind: 'plan',
            text: event.plan,
            permission: { id: event.id, detail: '', preview: '', canAllowEdits: true, state: 'pending' },
          },
        ],
      };
    case 'permission_result':
      return {
        ...state,
        entries: state.entries.map((entry) =>
          entry.permission?.id === event.id
            ? { ...entry, permission: { ...entry.permission, state: event.allowed ? 'allowed' : 'denied' } }
            : entry
        ),
      };
    case 'status':
      return { ...state, busy: event.state === 'running' };
    default:
      return state;
  }
};

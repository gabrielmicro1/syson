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

import { useCallback, useEffect, useReducer, useState } from 'react';
import { applyChatEvent, initialChatState } from './chatEvents';
import {
  ChatBridgeEvent,
  ChatConnection,
  ChatMode,
  ChatState,
  PermissionDecision,
  SlashCommand,
} from './ChatView.types';

/**
 * The local bridge runs the Claude Code CLI of this computer. It listens on 127.0.0.1 only and accepts this page's
 * origin only, so the chat never leaves the machine. Another address can be set in local storage under
 * `syson.chat.bridge`.
 */
export const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:8090';

export const getBridgeUrl = (): string => {
  try {
    // Only a bridge on this computer: the chat drives the user's own Claude Code.
    const url = window.localStorage.getItem('syson.chat.bridge');
    return url && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url) ? url : DEFAULT_BRIDGE_URL;
  } catch (error) {
    return DEFAULT_BRIDGE_URL;
  }
};

export interface UseChatBridgeValue {
  state: ChatState;
  connection: ChatConnection;
  send: (text: string) => Promise<boolean>;
  stop: () => void;
  reset: () => void;
  answerPermission: (id: string, decision: PermissionDecision) => void;
  setMode: (mode: ChatMode) => void;
  /** Saves a file under attachments/ in the model folder; resolves to its path there, or null. */
  upload: (file: File) => Promise<string | null>;
  /** The address that opens a file of the model folder in a new tab. */
  fileUrl: (path: string) => string;
  bundleUrl: string;
  /** The commands offered after "/": the panel's own and the plugin's skills. */
  commands: SlashCommand[];
}

const reducer = (state: ChatState, event: ChatBridgeEvent): ChatState => applyChatEvent(state, event);

/**
 * Keeps the conversation of one SysON project in step with the local bridge.
 */
export const useChatBridge = (editingContextId: string): UseChatBridgeValue => {
  const [state, dispatch] = useReducer(reducer, initialChatState);
  const [connection, setConnection] = useState<ChatConnection>('connecting');
  const [commands, setCommands] = useState<SlashCommand[]>([]);
  const base = getBridgeUrl();
  const project = encodeURIComponent(editingContextId);

  useEffect(() => {
    setConnection('connecting');
    const source = new EventSource(`${base}/events?project=${project}`);
    source.onopen = () => setConnection('connected');
    source.onerror = () => setConnection('offline');
    source.onmessage = (message: MessageEvent<string>) => {
      try {
        dispatch(JSON.parse(message.data) as ChatBridgeEvent);
      } catch (error) {
        // A line that is not an event is ignored.
      }
    };
    return () => source.close();
  }, [base, project]);

  useEffect(() => {
    if (connection === 'connected') {
      fetch(`${base}/commands?project=${project}`)
        .then((response) => (response.ok ? (response.json() as Promise<SlashCommand[]>) : []))
        .then((list) => setCommands(Array.isArray(list) ? list : []))
        .catch(() => setCommands([]));
    }
  }, [base, project, connection]);

  const post = useCallback(
    (path: string, body?: object) =>
      fetch(`${base}/${path}?project=${project}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      }),
    [base, project]
  );

  const send = useCallback(
    async (text: string): Promise<boolean> => {
      try {
        const response = await post('message', { text });
        return response.ok;
      } catch (error) {
        setConnection('offline');
        return false;
      }
    },
    [post]
  );

  const stop = useCallback(() => {
    post('stop').catch(() => setConnection('offline'));
  }, [post]);

  const reset = useCallback(() => {
    post('reset').catch(() => setConnection('offline'));
  }, [post]);

  const answerPermission = useCallback(
    (id: string, decision: PermissionDecision) => {
      post('permission', { id, decision }).catch(() => setConnection('offline'));
    },
    [post]
  );

  const setMode = useCallback(
    (mode: ChatMode) => {
      post('mode', { mode }).catch(() => setConnection('offline'));
    },
    [post]
  );

  const upload = useCallback(
    async (file: File): Promise<string | null> => {
      try {
        const response = await fetch(`${base}/upload?project=${project}&name=${encodeURIComponent(file.name)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file,
        });
        return response.ok ? ((await response.json()) as { path: string }).path : null;
      } catch (error) {
        return null;
      }
    },
    [base, project]
  );

  const fileUrl = useCallback(
    (path: string) =>
      `${base}/file?project=${project}&path=${encodeURIComponent(path)}&token=${encodeURIComponent(state.fileToken)}`,
    [base, project, state.fileToken]
  );

  const bundleUrl = `${base}/bundle?project=${project}&token=${encodeURIComponent(state.fileToken)}`;

  return { state, connection, send, stop, reset, answerPermission, setMode, upload, fileUrl, bundleUrl, commands };
};

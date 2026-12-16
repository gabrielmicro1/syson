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

/** One event sent by the local chat bridge over server-sent events. */
/** Permission mode of the conversation, as in Claude Code: read only, ask before edits, or edit freely. */
export type ChatMode = 'plan' | 'ask' | 'auto';

/** The engineer's answer to a permission request. */
export type PermissionDecision = 'allow' | 'deny' | 'allow-edits' | 'approve-ask' | 'approve-auto';

export type ChatBridgeEvent =
  | {
      kind: 'history';
      events: ChatBridgeEvent[];
      busy: boolean;
      mode?: ChatMode;
      fileToken?: string;
      links?: ChatLinks;
    }
  | { kind: 'user'; id?: string; text: string }
  | { kind: 'received'; id: string }
  | { kind: 'delta'; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'tool'; name: string; detail: string }
  | { kind: 'error'; text: string }
  | { kind: 'done'; seconds: number; denied: string[] }
  | { kind: 'walkthrough'; title: string; steps: number; notFound: string[] }
  | { kind: 'status'; state: 'running' | 'idle' }
  | { kind: 'mode'; mode: ChatMode }
  | { kind: 'commit'; sha: string; files: string[] }
  | { kind: 'pages'; files: string[] }
  | { kind: 'permission'; id: string; tool: string; detail: string; preview: string; canAllowEdits: boolean }
  | { kind: 'permission_result'; id: string; allowed: boolean }
  | { kind: 'plan'; id: string; plan: string };

/** What the bridge can hand out besides the conversation. */
export interface ChatLinks {
  /** A zip of the model, prompt, file list, inputs and rubric can be downloaded. */
  bundle: boolean;
  /** Path of the task review page (prompt, files and rubric), if the task has one. */
  taskReview: string | null;
}

export interface ChatEntry {
  kind: 'user' | 'assistant' | 'tool' | 'error' | 'walkthrough' | 'commit' | 'pages' | 'permission' | 'plan';
  text: string;
  /** For a user entry: the bridge's id of the message, and whether Claude has started on it. */
  id?: string;
  received?: boolean;
  /** For a commit entry: the files the turn changed, relative to the model folder. */
  files?: string[];
  /** For a walkthrough entry: its number of steps. */
  steps?: number;
  /** For a permission entry: the request it answers, what the tool would do, and its state. */
  permission?: {
    id: string;
    detail: string;
    preview: string;
    canAllowEdits: boolean;
    state: 'pending' | 'allowed' | 'denied';
  };
}

export interface ChatState {
  entries: ChatEntry[];
  draft: string;
  busy: boolean;
  mode: ChatMode;
  /** Token the bridge requires to open a file of the model folder. */
  fileToken: string;
  links: ChatLinks;
}

export type ChatConnection = 'connecting' | 'connected' | 'offline';

/** A command the engineer can type after "/": the panel's own (run by the bridge) or a skill of the plugin. */
export interface SlashCommand {
  name: string;
  /** `<required>` and `[optional]` arguments, e.g. `<name> [<tag or commit>]`. */
  args: string;
  description: string;
}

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

export interface GQLWalkthroughStep {
  title: string;
  text: string;
  representationId: string | null;
  selectedElementIds: string[];
  notFound: string[];
}

export interface GQLWalkthrough {
  title: string;
  steps: GQLWalkthroughStep[];
}

export interface UseWalkthroughValue {
  walkthrough: GQLWalkthrough | null;
  loading: boolean;
  /**
   * True when the query failed and no walkthrough data was loaded before. After a successful load, a later failed
   * fetch keeps the loaded data and leaves this false.
   */
  error: boolean;
  /**
   * Fetches the walkthrough again. Never rejects: a failure is reported by the error state and a toast, and
   * resolves to { fetched: false }.
   */
  refetch: () => Promise<WalkthroughRefetchResult>;
}

export type WalkthroughRefetchResult = { fetched: true; walkthrough: GQLWalkthrough | null } | { fetched: false };

export interface GQLGetWalkthroughVariables {
  editingContextId: string;
}

export interface GQLGetWalkthroughData {
  viewer: GQLViewer;
}

export interface GQLViewer {
  editingContext: GQLEditingContext;
}

export interface GQLEditingContext {
  walkthrough: GQLWalkthrough | null;
}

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
import { GQLMessage } from '@eclipse-sirius/sirius-components-core';

export interface UseWalkthroughMutationsValue {
  uploadWalkthrough: (content: string) => Promise<boolean>;
  deleteWalkthrough: () => Promise<boolean>;
  loading: boolean;
}

export interface GQLUploadWalkthroughInput {
  id: string;
  editingContextId: string;
  content: string;
}

export interface GQLUploadWalkthroughVariables {
  input: GQLUploadWalkthroughInput;
}

export interface GQLUploadWalkthroughData {
  uploadWalkthrough: GQLUploadWalkthroughPayload;
}

export interface GQLUploadWalkthroughPayload {
  __typename: string;
}

export interface GQLUploadWalkthroughSuccessPayload extends GQLUploadWalkthroughPayload {
  __typename: 'UploadWalkthroughSuccessPayload';
  id: string;
  notFound: string[];
  warnings: string[];
}

export interface GQLDeleteWalkthroughInput {
  id: string;
  editingContextId: string;
}

export interface GQLDeleteWalkthroughVariables {
  input: GQLDeleteWalkthroughInput;
}

export interface GQLDeleteWalkthroughData {
  deleteWalkthrough: GQLDeleteWalkthroughPayload;
}

export interface GQLDeleteWalkthroughPayload {
  __typename: string;
}

export interface GQLWalkthroughErrorPayload extends GQLUploadWalkthroughPayload, GQLDeleteWalkthroughPayload {
  __typename: 'ErrorPayload';
  messages: GQLMessage[] | null;
}

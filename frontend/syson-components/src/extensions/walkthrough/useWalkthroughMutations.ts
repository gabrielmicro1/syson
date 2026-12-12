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
import { gql, useMutation } from '@apollo/client';
import { GQLMessage, useMultiToast } from '@eclipse-sirius/sirius-components-core';
import {
  GQLDeleteWalkthroughData,
  GQLDeleteWalkthroughVariables,
  GQLUploadWalkthroughData,
  GQLUploadWalkthroughPayload,
  GQLUploadWalkthroughSuccessPayload,
  GQLUploadWalkthroughVariables,
  GQLWalkthroughErrorPayload,
  UseWalkthroughMutationsValue,
} from './useWalkthroughMutations.types';

export const uploadWalkthroughMutation = gql`
  mutation uploadWalkthrough($input: UploadWalkthroughInput!) {
    uploadWalkthrough(input: $input) {
      __typename
      ... on ErrorPayload {
        messages {
          body
          level
        }
      }
      ... on UploadWalkthroughSuccessPayload {
        id
        notFound
        warnings
      }
    }
  }
`;

export const deleteWalkthroughMutation = gql`
  mutation deleteWalkthrough($input: DeleteWalkthroughInput!) {
    deleteWalkthrough(input: $input) {
      __typename
      ... on ErrorPayload {
        messages {
          body
          level
        }
      }
    }
  }
`;

const unexpectedErrorMessage = 'An unexpected error has occurred, please refresh the page';

const isErrorPayload = (payload: { __typename: string }): payload is GQLWalkthroughErrorPayload =>
  payload.__typename === 'ErrorPayload';

const isUploadSuccessPayload = (payload: GQLUploadWalkthroughPayload): payload is GQLUploadWalkthroughSuccessPayload =>
  payload.__typename === 'UploadWalkthroughSuccessPayload';

export const useWalkthroughMutations = (editingContextId: string): UseWalkthroughMutationsValue => {
  const { addErrorMessage, addMessages } = useMultiToast();

  const [performUpload, { loading: uploadLoading }] = useMutation<
    GQLUploadWalkthroughData,
    GQLUploadWalkthroughVariables
  >(uploadWalkthroughMutation);
  const [performDelete, { loading: deleteLoading }] = useMutation<
    GQLDeleteWalkthroughData,
    GQLDeleteWalkthroughVariables
  >(deleteWalkthroughMutation);

  const reportErrorPayload = (payload: GQLWalkthroughErrorPayload) => {
    if (payload.messages && payload.messages.length > 0) {
      addMessages(payload.messages);
    } else {
      addErrorMessage(unexpectedErrorMessage);
    }
  };

  const uploadWalkthrough = async (content: string): Promise<boolean> => {
    try {
      const { data } = await performUpload({
        variables: { input: { id: crypto.randomUUID(), editingContextId, content } },
      });
      const payload = data?.uploadWalkthrough;
      if (!payload) {
        addErrorMessage(unexpectedErrorMessage);
        return false;
      }
      if (isErrorPayload(payload)) {
        reportErrorPayload(payload);
        return false;
      }
      if (isUploadSuccessPayload(payload)) {
        const messages: GQLMessage[] = payload.warnings.map((warning) => ({ body: warning, level: 'WARNING' }));
        if (payload.notFound.length > 0) {
          messages.push({
            body: `Uploaded. ${payload.notFound.length} name(s) not found in the model.`,
            level: 'WARNING',
          });
        }
        if (messages.length > 0) {
          addMessages(messages);
        }
      }
      return true;
    } catch (error) {
      addErrorMessage(unexpectedErrorMessage);
      return false;
    }
  };

  const deleteWalkthrough = async (): Promise<boolean> => {
    try {
      const { data } = await performDelete({
        variables: { input: { id: crypto.randomUUID(), editingContextId } },
      });
      const payload = data?.deleteWalkthrough;
      if (!payload) {
        addErrorMessage(unexpectedErrorMessage);
        return false;
      }
      if (isErrorPayload(payload)) {
        reportErrorPayload(payload);
        return false;
      }
      return true;
    } catch (error) {
      addErrorMessage(unexpectedErrorMessage);
      return false;
    }
  };

  return { uploadWalkthrough, deleteWalkthrough, loading: uploadLoading || deleteLoading };
};

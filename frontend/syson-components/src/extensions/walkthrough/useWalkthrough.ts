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
import { gql, useQuery } from '@apollo/client';
import { useMultiToast } from '@eclipse-sirius/sirius-components-core';
import { useEffect } from 'react';
import {
  GQLGetWalkthroughData,
  GQLGetWalkthroughVariables,
  UseWalkthroughValue,
  WalkthroughRefetchResult,
} from './useWalkthrough.types';

export const getWalkthroughQuery = gql`
  query getWalkthrough($editingContextId: ID!) {
    viewer {
      editingContext(editingContextId: $editingContextId) {
        walkthrough {
          title
          steps {
            title
            text
            representationId
            selectedElementIds
            notFound
          }
        }
      }
    }
  }
`;

export const useWalkthrough = (editingContextId: string): UseWalkthroughValue => {
  const { loading, data, previousData, error, refetch } = useQuery<GQLGetWalkthroughData, GQLGetWalkthroughVariables>(
    getWalkthroughQuery,
    {
      variables: { editingContextId },
    }
  );

  const { addErrorMessage } = useMultiToast();

  useEffect(() => {
    if (error) {
      addErrorMessage(error.message);
    }
  }, [error]);

  const loadedData = data ?? previousData;
  const walkthrough = loadedData?.viewer.editingContext.walkthrough ?? null;

  return {
    walkthrough,
    loading,
    error: !!error && !loadedData,
    refetch: () =>
      refetch()
        .then(
          // Apollo resolves a refetch superseded by a newer one with undefined: nothing was fetched for it.
          (result): WalkthroughRefetchResult =>
            result
              ? { fetched: true, walkthrough: result.data?.viewer.editingContext.walkthrough ?? null }
              : { fetched: false }
        )
        // A failed refetch is reported by the error state and the toast above.
        .catch((): WalkthroughRefetchResult => ({ fetched: false })),
  };
};

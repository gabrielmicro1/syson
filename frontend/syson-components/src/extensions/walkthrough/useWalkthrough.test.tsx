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
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GQLGetWalkthroughData, GQLWalkthrough, WalkthroughRefetchResult } from './useWalkthrough.types';
import { useWalkthrough } from './useWalkthrough';

const mocks = vi.hoisted(() => ({
  refetch: vi.fn(),
}));

vi.mock('@apollo/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@apollo/client')>();
  return {
    ...actual,
    useQuery: () => ({
      loading: false,
      data: undefined,
      previousData: undefined,
      error: undefined,
      refetch: mocks.refetch,
    }),
  };
});

vi.mock('@eclipse-sirius/sirius-components-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@eclipse-sirius/sirius-components-core')>();
  return {
    ...actual,
    useMultiToast: () => ({ addErrorMessage: vi.fn(), addMessages: vi.fn() }),
  };
});

const newer: GQLWalkthrough = {
  title: 'Newer',
  steps: [{ title: 'Step', text: 'Text', representationId: null, selectedElementIds: ['element-new'], notFound: [] }],
};

const dataOf = (walkthrough: GQLWalkthrough): GQLGetWalkthroughData => ({
  viewer: { editingContext: { walkthrough } },
});

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

const deferred = <T,>(): Deferred<T> => {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
};

afterEach(() => {
  mocks.refetch.mockReset();
});

describe('useWalkthrough', () => {
  it('reports a refetch superseded by a newer one as not fetched, without rejecting', async () => {
    const older = deferred<unknown>();
    const newerRequest = deferred<unknown>();
    mocks.refetch.mockReturnValueOnce(older.promise).mockReturnValueOnce(newerRequest.promise);
    const { result } = renderHook(() => useWalkthrough('editing-context-1'));

    const olderResult = result.current.refetch();
    const newerResult = result.current.refetch();

    // Apollo resolves the newer request with its data, and the superseded one with undefined, afterwards.
    newerRequest.resolve({ data: dataOf(newer) });
    expect(await newerResult).toEqual<WalkthroughRefetchResult>({ fetched: true, walkthrough: newer });
    older.resolve(undefined);
    expect(await olderResult).toEqual<WalkthroughRefetchResult>({ fetched: false });
  });

  it('reports a failed refetch as not fetched, without rejecting', async () => {
    mocks.refetch.mockReturnValueOnce(Promise.reject(new Error('The server is not reachable')));
    const { result } = renderHook(() => useWalkthrough('editing-context-1'));

    expect(await result.current.refetch()).toEqual<WalkthroughRefetchResult>({ fetched: false });
  });
});

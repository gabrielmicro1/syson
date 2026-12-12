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
import { Selection } from '@eclipse-sirius/sirius-components-core';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GQLGetWalkthroughData, GQLWalkthrough } from './useWalkthrough.types';
import { WalkthroughView } from './WalkthroughView';

/*
 * The real panel and the real useWalkthrough, over a stubbed Apollo query whose refetches resolve when the test says
 * so, as Apollo does when a refetch is superseded by a newer one: the newer resolves with its data, the older later
 * with undefined.
 */

const mocks = vi.hoisted(() => ({
  setSelection: vi.fn(),
  refetch: vi.fn(),
  data: null as unknown,
}));

vi.mock('@apollo/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@apollo/client')>();
  return {
    ...actual,
    useQuery: () => ({
      loading: false,
      data: mocks.data,
      previousData: undefined,
      error: undefined,
      refetch: mocks.refetch,
    }),
    useMutation: () => [vi.fn(), { loading: false }],
  };
});

vi.mock('@eclipse-sirius/sirius-components-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@eclipse-sirius/sirius-components-core')>();
  return {
    ...actual,
    useSelection: () => ({ selection: { entries: [] }, setSelection: mocks.setSelection }),
    useMultiToast: () => ({ addErrorMessage: vi.fn(), addMessages: vi.fn() }),
    useWorkbench: () => ({
      displayedRepresentationMetadata: null,
      getDisplayedRepresentationHandle: () => null,
      getWorkbenchPanelHandles: () => [],
    }),
  };
});

const step = (title: string, elementId: string) => ({
  title,
  text: title,
  representationId: null,
  selectedElementIds: [elementId],
  notFound: [],
});

const walkthrough: GQLWalkthrough = {
  title: 'Tour',
  steps: [step('First step', 'element-1'), step('Second step', 'element-2'), step('Third step', 'element-3')],
};

const dataOf = (value: GQLWalkthrough): GQLGetWalkthroughData => ({
  viewer: { editingContext: { walkthrough: value } },
});

interface Deferred {
  promise: Promise<unknown>;
  resolve: (value: unknown) => void;
}

const deferred = (): Deferred => {
  let resolve: (value: unknown) => void = () => {};
  const promise = new Promise<unknown>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
};

afterEach(() => {
  cleanup();
  mocks.setSelection.mockReset();
  mocks.refetch.mockReset();
  window.localStorage.clear();
});

describe('WalkthroughView with a superseded refetch', () => {
  it('applies only the newer step when an older refetch resolves after a newer one, and nothing throws', async () => {
    mocks.data = dataOf(walkthrough);
    const older = deferred();
    const newer = deferred();
    mocks.refetch.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
    render(
      <WalkthroughView
        id="walkthrough"
        editingContextId="editing-context-1"
        readOnly={false}
        initialConfiguration={null}
      />
    );
    expect(screen.getByText('Step 1 of 3')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Step 3 of 3')).toBeTruthy();

    await act(async () => {
      newer.resolve({ data: dataOf(walkthrough) });
      await newer.promise;
    });
    await act(async () => {
      older.resolve(undefined);
      await older.promise;
      await new Promise((resolve) => setTimeout(resolve, 10));
    });

    const selections = mocks.setSelection.mock.calls.map((call) =>
      (call[0] as Selection).entries.map((entry) => entry.id)
    );
    expect(selections).toEqual([['element-3']]);
  });
});

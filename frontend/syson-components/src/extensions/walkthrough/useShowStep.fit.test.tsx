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
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useShowStep } from './useShowStep';
import { GQLWalkthroughStep } from './useWalkthrough.types';
import { setDiagramReady } from './walkthroughReadyDiagrams';

const mocks = vi.hoisted(() => ({
  calls: [] as string[],
  displayedRepresentationId: null as string | null,
}));

const record = (target: string) => (selection: Selection) =>
  mocks.calls.push(`${target}:${selection.entries.map((entry) => entry.id).join(',')}`);

vi.mock('./walkthroughFitRequests', () => ({
  requestFit: (representationId: string, elementIds: string[]) =>
    mocks.calls.push(`fit:${representationId}:${elementIds.join(',')}`),
  clearFitRequests: () => mocks.calls.push('clearFits'),
}));

vi.mock('@eclipse-sirius/sirius-components-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@eclipse-sirius/sirius-components-core')>();
  return {
    ...actual,
    useSelection: () => ({ selection: { entries: [] }, setSelection: record('setSelection') }),
    useWorkbench: () => ({
      displayedRepresentationMetadata: mocks.displayedRepresentationId
        ? { id: mocks.displayedRepresentationId, label: '', kind: '', iconURLs: [], description: { id: '' } }
        : null,
      getDisplayedRepresentationHandle: () =>
        mocks.displayedRepresentationId
          ? { id: mocks.displayedRepresentationId, applySelection: record('representation') }
          : null,
      getWorkbenchPanelHandles: () => [],
    }),
  };
});

const step = (representationId: string | null, selectedElementIds: string[]): GQLWalkthroughStep => ({
  title: 'Step',
  text: '',
  representationId,
  selectedElementIds,
  notFound: [],
});

beforeEach(() => {
  mocks.calls = [];
  mocks.displayedRepresentationId = null;
  setDiagramReady('d1', false);
  setDiagramReady('d2', false);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useShowStep, bringing the elements into view', () => {
  it('asks the diagram to fit its elements right after selecting them', () => {
    const { result, rerender } = renderHook(() => useShowStep());

    act(() => result.current.showStep(step('d1', ['a', 'b'])));
    mocks.displayedRepresentationId = 'd1';
    rerender();
    act(() => setDiagramReady('d1', true));

    expect(mocks.calls).toEqual([
      'clearFits',
      'setSelection:d1',
      'setSelection:a,b',
      'representation:a,b',
      'fit:d1:a,b',
    ]);
  });

  it('asks the diagram of a step that selects nothing to fit as a whole, without selecting', () => {
    mocks.displayedRepresentationId = 'd1';
    const { result } = renderHook(() => useShowStep());
    act(() => setDiagramReady('d1', true));

    act(() => result.current.showStep(step('d1', [])));

    expect(mocks.calls).toEqual(['clearFits', 'setSelection:d1', 'fit:d1:']);
  });

  it('never asks to fit for a step without a diagram', () => {
    mocks.displayedRepresentationId = 'd1';
    const { result } = renderHook(() => useShowStep());

    act(() => result.current.showStep(step(null, ['c'])));

    expect(mocks.calls).toEqual(['clearFits', 'setSelection:c', 'representation:c']);
  });

  it('never asks to fit for a step the reader has left', () => {
    const { result, rerender } = renderHook(() => useShowStep());

    act(() => result.current.showStep(step('d1', ['a'])));
    act(() => result.current.cancelStep());
    mocks.displayedRepresentationId = 'd1';
    rerender();
    act(() => setDiagramReady('d1', true));

    expect(mocks.calls).toEqual(['clearFits', 'setSelection:d1', 'clearFits']);
  });

  it('never asks another diagram to fit when the late selection falls back', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(() => useShowStep());

    act(() => result.current.showStep(step('d1', ['a'])));
    mocks.displayedRepresentationId = 'd2';
    rerender();
    act(() => setDiagramReady('d2', true));
    act(() => {
      vi.advanceTimersByTime(5100);
    });

    expect(mocks.calls).toEqual(['clearFits', 'setSelection:d1', 'setSelection:a']);
  });
});

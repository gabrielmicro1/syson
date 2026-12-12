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
import { setDiagramArranging } from './walkthroughArrangingDiagrams';
import { setDiagramReady } from './walkthroughReadyDiagrams';

const mocks = vi.hoisted(() => ({
  calls: [] as string[],
  displayedRepresentationId: null as string | null,
  failingViewHandle: false,
}));

const record = (target: string) => (selection: Selection) =>
  mocks.calls.push(`${target}:${selection.entries.map((entry) => entry.id).join(',')}`);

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
      getWorkbenchPanelHandles: () => [
        {
          getWorkbenchViewHandles: () => [
            ...(mocks.failingViewHandle
              ? [
                  {
                    id: 'failing',
                    getWorkbenchViewConfiguration: () => ({}),
                    applySelection: () => {
                      throw new Error('This view cannot apply a selection');
                    },
                  },
                ]
              : []),
            { id: 'explorer', getWorkbenchViewConfiguration: () => ({}), applySelection: record('explorer') },
            { id: 'walkthrough', getWorkbenchViewConfiguration: () => ({}), applySelection: null },
          ],
        },
      ],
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
  mocks.failingViewHandle = false;
  setDiagramReady('d1', false);
  setDiagramReady('d2', false);
  setDiagramArranging('d1', false);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useShowStep', () => {
  it('opens the diagram, then applies the elements everywhere once the diagram is displayed and ready', () => {
    const { result, rerender } = renderHook(() => useShowStep());

    act(() => result.current.showStep(step('d1', ['a', 'b'])));
    expect(mocks.calls).toEqual(['setSelection:d1']);

    mocks.displayedRepresentationId = 'd1';
    rerender();
    expect(mocks.calls).toEqual(['setSelection:d1']);

    act(() => setDiagramReady('d1', true));
    expect(mocks.calls).toEqual(['setSelection:d1', 'setSelection:a,b', 'explorer:a,b', 'representation:a,b']);
  });

  it('does not apply the elements when the ready diagram is not the displayed one', () => {
    const { result } = renderHook(() => useShowStep());
    act(() => setDiagramReady('d1', true));

    act(() => result.current.showStep(step('d1', ['a'])));
    expect(mocks.calls).toEqual(['setSelection:d1']);
  });

  it('applies the elements of a step without a diagram at once, to the displayed representation too', () => {
    mocks.displayedRepresentationId = 'd2';
    const { result } = renderHook(() => useShowStep());

    act(() => result.current.showStep(step(null, ['c'])));
    expect(mocks.calls).toEqual(['setSelection:c', 'explorer:c', 'representation:c']);
  });

  it('never applies the elements of a step that a newer step replaced', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(() => useShowStep());

    act(() => result.current.showStep(step('d1', ['a'])));
    act(() => result.current.showStep(step('d2', ['b'])));
    mocks.displayedRepresentationId = 'd2';
    rerender();
    act(() => setDiagramReady('d1', true));
    act(() => setDiagramReady('d2', true));
    act(() => {
      vi.advanceTimersByTime(6000);
    });

    expect(mocks.calls).toEqual([
      'setSelection:d1',
      'setSelection:d2',
      'setSelection:b',
      'explorer:b',
      'representation:b',
    ]);
  });

  it('applies the elements anyway when the diagram does not become ready in time', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useShowStep());

    act(() => result.current.showStep(step('d1', ['a'])));
    act(() => {
      vi.advanceTimersByTime(4900);
    });
    expect(mocks.calls).toEqual(['setSelection:d1']);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(mocks.calls).toEqual(['setSelection:d1', 'setSelection:a', 'explorer:a']);
  });

  it('keeps a late selection off another diagram that the reader displayed in the meantime', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(() => useShowStep());

    act(() => result.current.showStep(step('d1', ['a'])));
    mocks.displayedRepresentationId = 'd2';
    rerender();
    act(() => setDiagramReady('d2', true));
    act(() => {
      vi.advanceTimersByTime(5100);
    });

    expect(mocks.calls).toEqual(['setSelection:d1', 'setSelection:a', 'explorer:a']);
  });

  it('applies the selection to the remaining handles when one of them fails', () => {
    mocks.failingViewHandle = true;
    mocks.displayedRepresentationId = 'd2';
    const { result } = renderHook(() => useShowStep());

    expect(() => act(() => result.current.showStep(step(null, ['c'])))).not.toThrow();
    expect(mocks.calls).toEqual(['setSelection:c', 'explorer:c', 'representation:c']);
  });

  it('applies the selection once more when the diagram becomes ready after the fallback', () => {
    vi.useFakeTimers();
    mocks.displayedRepresentationId = 'd1';
    const { result } = renderHook(() => useShowStep());

    act(() => result.current.showStep(step('d1', ['a'])));
    act(() => {
      vi.advanceTimersByTime(5100);
    });
    expect(mocks.calls).toEqual(['setSelection:d1', 'setSelection:a', 'explorer:a', 'representation:a']);

    // The arranged nodes replace the nodes selected by the fallback; the diagram then reports itself ready.
    act(() => setDiagramReady('d1', true));
    expect(mocks.calls).toEqual([
      'setSelection:d1',
      'setSelection:a',
      'explorer:a',
      'representation:a',
      'setSelection:a',
      'explorer:a',
      'representation:a',
    ]);

    act(() => setDiagramReady('d1', false));
    act(() => setDiagramReady('d1', true));
    act(() => {
      vi.advanceTimersByTime(60000);
    });
    expect(mocks.calls).toHaveLength(7);
  });

  it('does not apply the late selection once the reader has left the step', () => {
    vi.useFakeTimers();
    mocks.displayedRepresentationId = 'd1';
    const { result } = renderHook(() => useShowStep());

    act(() => result.current.showStep(step('d1', ['a'])));
    act(() => {
      vi.advanceTimersByTime(5100);
    });
    act(() => result.current.showStep(step(null, [])));
    act(() => setDiagramReady('d1', true));

    expect(mocks.calls).toEqual(['setSelection:d1', 'setSelection:a', 'explorer:a', 'representation:a']);
  });

  it('waits up to 30 s instead of 5 s while the diagram of the step is being arranged', () => {
    vi.useFakeTimers();
    mocks.displayedRepresentationId = 'd1';
    const { result } = renderHook(() => useShowStep());

    act(() => result.current.showStep(step('d1', ['a'])));
    act(() => setDiagramArranging('d1', true));
    act(() => {
      vi.advanceTimersByTime(29000);
    });
    expect(mocks.calls).toEqual(['setSelection:d1']);

    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(mocks.calls).toEqual(['setSelection:d1', 'setSelection:a', 'explorer:a', 'representation:a']);
  });

  it('selects as soon as the diagram that was being arranged is ready', () => {
    vi.useFakeTimers();
    mocks.displayedRepresentationId = 'd1';
    const { result } = renderHook(() => useShowStep());

    act(() => result.current.showStep(step('d1', ['a'])));
    act(() => setDiagramArranging('d1', true));
    act(() => {
      vi.advanceTimersByTime(12000);
    });
    act(() => {
      setDiagramArranging('d1', false);
      setDiagramReady('d1', true);
    });

    expect(mocks.calls).toEqual(['setSelection:d1', 'setSelection:a', 'explorer:a', 'representation:a']);
  });
});

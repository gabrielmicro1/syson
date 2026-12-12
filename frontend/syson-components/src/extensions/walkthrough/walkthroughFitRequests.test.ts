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
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearFitRequests, finishFitRequest, requestFit, useFitRequest } from './walkthroughFitRequests';

afterEach(() => {
  cleanup();
  clearFitRequests();
});

describe('walkthroughFitRequests', () => {
  it('has no request until one is made, and holds the element ids of its own diagram only', () => {
    const { result } = renderHook(() => useFitRequest('f1'));
    expect(result.current).toBeNull();

    act(() => requestFit('f2', ['x']));
    expect(result.current).toBeNull();

    act(() => requestFit('f1', ['a', 'b']));
    expect(result.current?.elementIds).toEqual(['a', 'b']);
  });

  it('replaces an older request of the same diagram with a new one', () => {
    const { result } = renderHook(() => useFitRequest('f1'));
    act(() => requestFit('f1', ['a']));
    const first = result.current;
    act(() => requestFit('f1', ['a']));
    expect(result.current).not.toBe(first);
  });

  it('finishes only the request that was handled, not a newer one', () => {
    const { result } = renderHook(() => useFitRequest('f1'));
    act(() => requestFit('f1', ['a']));
    const handled = result.current;
    act(() => requestFit('f1', ['b']));
    act(() => {
      if (handled) {
        finishFitRequest('f1', handled);
      }
    });
    expect(result.current?.elementIds).toEqual(['b']);

    const latest = result.current;
    act(() => {
      if (latest) {
        finishFitRequest('f1', latest);
      }
    });
    expect(result.current).toBeNull();
  });

  it('drops every request when cleared', () => {
    const { result } = renderHook(() => [useFitRequest('f1'), useFitRequest('f2')]);
    act(() => {
      requestFit('f1', ['a']);
      requestFit('f2', []);
    });
    act(() => clearFitRequests());
    expect(result.current).toEqual([null, null]);
  });
});

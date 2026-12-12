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
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { setDiagramReady, useDiagramReady } from './walkthroughReadyDiagrams';
import { setDiagramUnarranged, useDiagramUnarranged } from './walkthroughUnarrangedDiagrams';

describe('walkthroughReadyDiagrams', () => {
  it('reports a diagram as not ready until it is marked ready, and follows its own diagram only', () => {
    const { result } = renderHook(() => useDiagramReady('r1'));
    expect(result.current).toBe(false);
    act(() => setDiagramReady('r2', true));
    expect(result.current).toBe(false);
    act(() => setDiagramReady('r1', true));
    expect(result.current).toBe(true);
    act(() => setDiagramReady('r1', false));
    expect(result.current).toBe(false);
  });

  it('keeps the readiness apart from the unarranged diagrams', () => {
    const { result } = renderHook(() => [useDiagramReady('r3'), useDiagramUnarranged('r3')]);
    act(() => setDiagramReady('r3', true));
    expect(result.current).toEqual([true, false]);
    act(() => setDiagramUnarranged('r3', true));
    act(() => setDiagramReady('r3', false));
    expect(result.current).toEqual([false, true]);
    act(() => setDiagramUnarranged('r3', false));
  });
});

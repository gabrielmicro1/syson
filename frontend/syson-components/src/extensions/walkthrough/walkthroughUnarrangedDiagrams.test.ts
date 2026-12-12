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
import { setDiagramUnarranged, useDiagramUnarranged } from './walkthroughUnarrangedDiagrams';

describe('walkthroughUnarrangedDiagrams', () => {
  it('reports a diagram as arranged until it is marked otherwise', () => {
    const { result } = renderHook(() => useDiagramUnarranged('u1'));
    expect(result.current).toBe(false);
  });

  it('follows the marks of its own diagram only', () => {
    const { result } = renderHook(() => useDiagramUnarranged('u2'));
    act(() => setDiagramUnarranged('u3', true));
    expect(result.current).toBe(false);
    act(() => setDiagramUnarranged('u2', true));
    expect(result.current).toBe(true);
    act(() => setDiagramUnarranged('u2', false));
    expect(result.current).toBe(false);
  });

  it('reports false when there is no diagram', () => {
    const { result } = renderHook(() => useDiagramUnarranged(null));
    expect(result.current).toBe(false);
  });
});

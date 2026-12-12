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
import { describe, expect, it } from 'vitest';
import { FIT_MAX_ZOOM, FIT_MIN_ZOOM, FIT_PADDING, nodeIdsToFit } from './walkthroughFitNodes';

const node = (id: string, targetObjectId: string, hidden: boolean = false) => ({
  id,
  hidden,
  data: { targetObjectId },
});
const edge = (id: string, source: string, target: string, targetObjectId: string, hidden: boolean = false) => ({
  id,
  source,
  target,
  hidden,
  data: { targetObjectId },
});

describe('nodeIdsToFit', () => {
  const nodes = [
    node('n-shaft', 'shaft'),
    node('n-fan', 'fan'),
    node('n-damper', 'damper'),
    node('n-hidden', 'louvre', true),
  ];
  const edges = [edge('e-1', 'n-fan', 'n-damper', 'fanToDamper'), edge('e-2', 'n-shaft', 'n-fan', 'hiddenLink', true)];

  it('keeps the nodes that draw the elements, whether or not they are selected, nested ones included', () => {
    expect(nodeIdsToFit(nodes, edges, ['shaft', 'fan'])).toEqual(['n-shaft', 'n-fan']);
  });

  it('uses the source and target nodes of an edge that draws an element', () => {
    expect(nodeIdsToFit(nodes, edges, ['fanToDamper'])).toEqual(['n-fan', 'n-damper']);
  });

  it('counts each node once', () => {
    expect(nodeIdsToFit(nodes, edges, ['fan', 'fanToDamper'])).toEqual(['n-fan', 'n-damper']);
  });

  it('ignores hidden nodes and hidden edges', () => {
    expect(nodeIdsToFit(nodes, edges, ['louvre', 'hiddenLink'])).toEqual([]);
  });

  it('returns nothing when no element is drawn, or when there are no elements', () => {
    expect(nodeIdsToFit(nodes, edges, ['notDrawn'])).toEqual([]);
    expect(nodeIdsToFit(nodes, edges, [])).toEqual([]);
  });

  it('never zooms in past 100% and keeps a readable minimum zoom', () => {
    expect(FIT_MAX_ZOOM).toBe(1);
    expect(FIT_MIN_ZOOM).toBeGreaterThanOrEqual(0.3);
    expect(FIT_MIN_ZOOM).toBeLessThan(FIT_MAX_ZOOM);
    expect(FIT_PADDING).toBeCloseTo(0.2);
  });
});

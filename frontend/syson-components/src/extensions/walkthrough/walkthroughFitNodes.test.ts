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
import {
  FIT_LOWER_MIN_ZOOM,
  FIT_MAX_ZOOM,
  FIT_MIN_ZOOM,
  FIT_PADDING,
  fitMinZoom,
  nodeIdsToFit,
} from './walkthroughFitNodes';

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

describe('fitMinZoom', () => {
  const viewport = { width: 1200, height: 900 };

  it('keeps the normal floor when the box fits at it', () => {
    expect(FIT_MIN_ZOOM).toBe(0.4);
    expect(fitMinZoom({ width: 1000, height: 800 }, viewport)).toBe(FIT_MIN_ZOOM);
    expect(fitMinZoom({ width: 2000, height: 1500 }, viewport)).toBe(FIT_MIN_ZOOM);
  });

  it('lowers the floor when the box does not fit at the normal floor', () => {
    expect(FIT_LOWER_MIN_ZOOM).toBe(0.2);
    // 4000 px wide needs 1200 / 1.2 / 4000 = 0.25 to fit.
    expect(fitMinZoom({ width: 4000, height: 1000 }, viewport)).toBe(FIT_LOWER_MIN_ZOOM);
  });

  it('keeps the lower floor when the box does not fit even at it', () => {
    // 6000 px high needs 900 / 1.2 / 6000 = 0.125 to fit.
    expect(fitMinZoom({ width: 1000, height: 6000 }, viewport)).toBe(FIT_LOWER_MIN_ZOOM);
  });

  it('keeps the normal floor for an empty box or an unmeasured viewport', () => {
    expect(fitMinZoom({ width: 0, height: 0 }, viewport)).toBe(FIT_MIN_ZOOM);
    expect(fitMinZoom({ width: 4000, height: 1000 }, { width: 0, height: 0 })).toBe(FIT_MIN_ZOOM);
  });

  it('still never zooms in past 100%', () => {
    expect(FIT_MAX_ZOOM).toBe(1);
    expect(FIT_PADDING).toBeCloseTo(0.2);
  });
});

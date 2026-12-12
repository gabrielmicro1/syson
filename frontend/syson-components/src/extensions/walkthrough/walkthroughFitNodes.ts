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

/**
 * Padding around the step's elements when the viewport is fitted to them, as a fraction of the viewport.
 */
export const FIT_PADDING = 0.2;

/**
 * Duration of the fit animation.
 */
export const FIT_DURATION_MS = 300;

/**
 * The fit never zooms out further than this, so that the step's elements stay readable, even if they then do not
 * all fit in the viewport.
 */
export const FIT_MIN_ZOOM = 0.4;

/**
 * The fit never zooms in past 100%.
 */
export const FIT_MAX_ZOOM = 1;

interface FitNode {
  id: string;
  hidden?: boolean;
  data: Record<string, unknown>;
}

interface FitEdge {
  source: string;
  target: string;
  hidden?: boolean;
  data?: Record<string, unknown>;
}

/**
 * The ids of the nodes to fit the viewport to: every visible node that draws one of the elements, matched on its
 * target object id (so a nested element counts even when the diagram did not select it because an ancestor is
 * selected), and the source and target nodes of every visible edge that draws one of them. Empty when none of the
 * elements is drawn.
 */
export const nodeIdsToFit = (nodes: FitNode[], edges: FitEdge[], elementIds: string[]): string[] => {
  const wanted = new Set(elementIds);
  const visibleNodeIds = new Set(nodes.filter((node) => !node.hidden).map((node) => node.id));
  const result = new Set<string>();
  nodes
    .filter((node) => !node.hidden && wanted.has(String(node.data['targetObjectId'])))
    .forEach((node) => result.add(node.id));
  edges
    .filter((edge) => !edge.hidden && wanted.has(String(edge.data?.['targetObjectId'])))
    .forEach((edge) => {
      [edge.source, edge.target].filter((id) => visibleNodeIds.has(id)).forEach((id) => result.add(id));
    });
  return [...result];
};

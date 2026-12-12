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
 * The fit does not zoom out further than this when the box to fit is in view at it, so that labels stay readable.
 */
export const FIT_MIN_ZOOM = 0.4;

/**
 * The floor used instead when the box is not in view at FIT_MIN_ZOOM: seeing which elements are highlighted matters
 * more than reading their labels. If the box is not in view even at this zoom, the fit stays at it and centres the
 * box.
 */
export const FIT_LOWER_MIN_ZOOM = 0.2;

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

interface Size {
  width: number;
  height: number;
}

/**
 * The minimum zoom to give React Flow's fitView for a box of this size in a viewport of this size: FIT_MIN_ZOOM when
 * the box, with the padding, is in view at that zoom, FIT_LOWER_MIN_ZOOM otherwise. React Flow takes the padding
 * as a fraction of the viewport (the usable size is the viewport size divided by 1 + padding).
 */
export const fitMinZoom = (box: Size, viewport: Size, padding: number = FIT_PADDING): number => {
  if (box.width <= 0 || box.height <= 0 || viewport.width <= 0 || viewport.height <= 0) {
    return FIT_MIN_ZOOM;
  }
  const zoomToFit = Math.min(viewport.width / (1 + padding) / box.width, viewport.height / (1 + padding) / box.height);
  return zoomToFit >= FIT_MIN_ZOOM ? FIT_MIN_ZOOM : FIT_LOWER_MIN_ZOOM;
};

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
 * The diagrams that a walkthrough step has opened and that may be arranged when they are displayed.
 *
 * The walkthrough panel and the diagram are separate React trees, so the request goes through this module.
 */
const requestedRepresentationIds = new Set<string>();

export const requestArrange = (representationId: string): void => {
  requestedRepresentationIds.add(representationId);
};

/**
 * Answers true once per request, then false until the diagram is requested again.
 */
export const takeArrangeRequest = (representationId: string): boolean =>
  requestedRepresentationIds.delete(representationId);

/**
 * Drops every outstanding request, so that only the step being shown can have its diagram arranged.
 */
export const clearArrangeRequests = (): void => {
  requestedRepresentationIds.clear();
};

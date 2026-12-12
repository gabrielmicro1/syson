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
import { useSyncExternalStore } from 'react';

export interface FitRequest {
  elementIds: string[];
}

/**
 * The viewport fits that useShowStep asks of a diagram once the step's selection has been applied to it, one per
 * diagram. WalkthroughStepFit, inside the diagram, handles its diagram's request and finishes it. Each request is a
 * new object, so a diagram can tell a new request from one it has already handled.
 */
const fitRequests = new Map<string, FitRequest>();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

export const requestFit = (representationId: string, elementIds: string[]): void => {
  fitRequests.set(representationId, { elementIds });
  notify();
};

/**
 * Removes the request of the diagram if it is still the given one; a newer request stays.
 */
export const finishFitRequest = (representationId: string, request: FitRequest): void => {
  if (fitRequests.get(representationId) === request) {
    fitRequests.delete(representationId);
    notify();
  }
};

/**
 * Drops every request, so that a step the reader has left never moves a viewport.
 */
export const clearFitRequests = (): void => {
  if (fitRequests.size > 0) {
    fitRequests.clear();
    notify();
  }
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useFitRequest = (representationId: string): FitRequest | null =>
  useSyncExternalStore(subscribe, () => fitRequests.get(representationId) ?? null);

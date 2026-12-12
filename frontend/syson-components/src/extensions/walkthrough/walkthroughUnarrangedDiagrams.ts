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

/**
 * The diagrams known to have never been laid out, as reported by WalkthroughAutoArrange from inside the
 * diagram, so that the walkthrough panel can tell the reader to arrange them.
 */
const unarrangedRepresentationIds = new Set<string>();
const listeners = new Set<() => void>();

export const setDiagramUnarranged = (representationId: string, unarranged: boolean): void => {
  if (unarranged === unarrangedRepresentationIds.has(representationId)) {
    return;
  }
  if (unarranged) {
    unarrangedRepresentationIds.add(representationId);
  } else {
    unarrangedRepresentationIds.delete(representationId);
  }
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useDiagramUnarranged = (representationId: string | null): boolean =>
  useSyncExternalStore(subscribe, () => representationId !== null && unarrangedRepresentationIds.has(representationId));

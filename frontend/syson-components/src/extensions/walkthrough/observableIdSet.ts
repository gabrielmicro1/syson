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

export interface ObservableIdSet {
  setMember: (id: string, member: boolean) => void;
  useMember: (id: string | null) => boolean;
}

/**
 * A set of ids shared between the walkthrough panel and the diagrams, which are separate React trees, with a hook
 * that re-renders when the membership of its id changes.
 */
export const createObservableIdSet = (): ObservableIdSet => {
  const ids = new Set<string>();
  const listeners = new Set<() => void>();

  const setMember = (id: string, member: boolean): void => {
    if (member === ids.has(id)) {
      return;
    }
    if (member) {
      ids.add(id);
    } else {
      ids.delete(id);
    }
    listeners.forEach((listener) => listener());
  };

  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const useMember = (id: string | null): boolean => useSyncExternalStore(subscribe, () => id !== null && ids.has(id));

  return { setMember, useMember };
};

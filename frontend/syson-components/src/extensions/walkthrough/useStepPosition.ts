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
import { useState } from 'react';

const storageKey = (editingContextId: string): string => `syson.walkthrough.step.${editingContextId}`;

const readStoredIndex = (editingContextId: string): number | null => {
  try {
    const value = window.localStorage.getItem(storageKey(editingContextId));
    if (value === null) {
      return null;
    }
    const index = Number.parseInt(value, 10);
    return Number.isNaN(index) ? null : index;
  } catch (error) {
    return null;
  }
};

const writeStoredIndex = (editingContextId: string, index: number) => {
  try {
    window.localStorage.setItem(storageKey(editingContextId), String(index));
  } catch (error) {
    // The position is a convenience: without storage the reader simply starts again at step 1.
  }
};

/**
 * Keeps the reader's current step per editing context in the browser storage.
 * A stored index outside 0..stepCount-1 falls back to 0.
 */
export const useStepPosition = (editingContextId: string, stepCount: number): [number, (index: number) => void] => {
  const [storedIndex, setStoredIndex] = useState<{ editingContextId: string; index: number | null }>(() => ({
    editingContextId,
    index: readStoredIndex(editingContextId),
  }));

  const index =
    storedIndex.editingContextId === editingContextId ? storedIndex.index : readStoredIndex(editingContextId);
  const position = index !== null && index >= 0 && index < stepCount ? index : 0;

  const setPosition = (newIndex: number) => {
    writeStoredIndex(editingContextId, newIndex);
    setStoredIndex({ editingContextId, index: newIndex });
  };

  return [position, setPosition];
};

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
import { useSelection, useWorkbench } from '@eclipse-sirius/sirius-components-core';
import { useEffect, useState } from 'react';
import { GQLWalkthroughStep } from './useWalkthrough.types';

interface PendingElementSelection {
  representationId: string;
  elementIds: string[];
}

/**
 * How long to wait for the workbench to display the step's diagram before selecting the elements anyway.
 */
const DIAGRAM_DISPLAY_TIMEOUT_MS = 2000;

/**
 * Applies the selection of a walkthrough step.
 *
 * This is the only place that decides how a step is shown. It uses two selections: first the diagram, so that
 * the workbench opens it, then, once the workbench displays that diagram, the elements, so that they are
 * selected and revealed in the diagram, the Explorer and the Details view. Two calls in the same event would be
 * batched by React into the last one only, which is why the element selection waits for the diagram.
 *
 * If a single selection holding the diagram and the elements turns out to give the same result in the running
 * application, replace the body of showStep with that one call and drop the pending state.
 */
export const useShowStep = (): ((step: GQLWalkthroughStep) => void) => {
  const { setSelection } = useSelection();
  const { displayedRepresentationMetadata } = useWorkbench();
  const [pending, setPending] = useState<PendingElementSelection | null>(null);

  const displayedRepresentationId = displayedRepresentationMetadata?.id ?? null;

  useEffect(() => {
    if (!pending) {
      return undefined;
    }
    const selectElements = () => {
      setSelection({ entries: pending.elementIds.map((id) => ({ id })) });
      setPending(null);
    };
    if (displayedRepresentationId === pending.representationId) {
      selectElements();
      return undefined;
    }
    const timeout = setTimeout(selectElements, DIAGRAM_DISPLAY_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [pending, displayedRepresentationId, setSelection]);

  return (step: GQLWalkthroughStep) => {
    const { representationId, selectedElementIds } = step;
    // Whatever the new step holds, the element selection still waiting for an earlier step must never be applied.
    setPending(null);
    if (representationId) {
      setSelection({ entries: [{ id: representationId }] });
      if (selectedElementIds.length > 0) {
        setPending({ representationId, elementIds: selectedElementIds });
      }
    } else if (selectedElementIds.length > 0) {
      setSelection({ entries: selectedElementIds.map((id) => ({ id })) });
    }
  };
};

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
import { Selection, useSelection, useWorkbench } from '@eclipse-sirius/sirius-components-core';
import { useEffect, useState } from 'react';
import { GQLWalkthroughStep } from './useWalkthrough.types';
import { useDiagramReady } from './walkthroughReadyDiagrams';

interface PendingElementSelection {
  representationId: string;
  elementIds: string[];
}

/**
 * How long to wait for the step's diagram to be displayed and ready before selecting the elements anyway.
 */
const DIAGRAM_READY_TIMEOUT_MS = 5000;

/**
 * Applies the selection of a walkthrough step.
 *
 * This is the only place that decides how a step is shown. It uses two selections: first the diagram, so that
 * the workbench opens it, then the elements. The elements wait until the workbench displays that diagram and the
 * diagram reports itself ready (nodes drawn and, when the walkthrough arranges it, arranged; see
 * WalkthroughAutoArrange), so that the diagram selects and reveals its nodes on their final positions. Two
 * selections in the same event would be batched by React into the last one only, which is another reason why the
 * element selection waits.
 *
 * Setting the selection only drives the Details view. The Explorer and the diagram select and reveal elements only
 * when the selection is applied to their handles, as the workbench does for a selection that comes from outside
 * (the URL or the omnibox): every view handle of every side panel, then the displayed representation.
 */
export const useShowStep = (): ((step: GQLWalkthroughStep) => void) => {
  const { setSelection } = useSelection();
  const { displayedRepresentationMetadata, getDisplayedRepresentationHandle, getWorkbenchPanelHandles } =
    useWorkbench();
  const [pending, setPending] = useState<PendingElementSelection | null>(null);
  const pendingDiagramReady = useDiagramReady(pending?.representationId ?? null);

  const displayedRepresentationId = displayedRepresentationMetadata?.id ?? null;

  const selectElements = (elementIds: string[]) => {
    const selection: Selection = { entries: elementIds.map((id) => ({ id })) };
    setSelection(selection);
    getWorkbenchPanelHandles().forEach((panelHandle) =>
      panelHandle.getWorkbenchViewHandles().forEach((viewHandle) => viewHandle.applySelection?.(selection))
    );
    getDisplayedRepresentationHandle()?.applySelection?.(selection);
  };

  useEffect(() => {
    if (!pending) {
      return undefined;
    }
    const selectPendingElements = () => {
      selectElements(pending.elementIds);
      setPending(null);
    };
    if (displayedRepresentationId === pending.representationId && pendingDiagramReady) {
      selectPendingElements();
      return undefined;
    }
    const timeout = setTimeout(selectPendingElements, DIAGRAM_READY_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [pending, displayedRepresentationId, pendingDiagramReady]);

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
      selectElements(selectedElementIds);
    }
  };
};

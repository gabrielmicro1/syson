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
import { useDiagramArranging } from './walkthroughArrangingDiagrams';
import { clearFitRequests, requestFit } from './walkthroughFitRequests';
import { useDiagramReady } from './walkthroughReadyDiagrams';

export interface UseShowStepValue {
  showStep: (step: GQLWalkthroughStep) => void;
  /**
   * Forgets the step being shown: nothing still waiting for it is applied any more.
   */
  cancelStep: () => void;
}

interface PendingElementSelection {
  representationId: string;
  elementIds: string[];
  fallbackApplied: boolean;
}

/**
 * How long to wait for the step's diagram to be displayed and ready before selecting the elements anyway.
 */
const DIAGRAM_READY_TIMEOUT_MS = 5000;

/**
 * The same wait while WalkthroughAutoArrange is arranging the step's diagram, which takes a while for a big diagram
 * on a loaded machine.
 */
const DIAGRAM_ARRANGE_TIMEOUT_MS = 30000;

/**
 * Applies a selection to one view or representation; a failure in one of them must not stop the others or break the
 * walkthrough panel, and there is nothing more the panel could do about it.
 */
const applyQuietly = (applySelection: ((selection: Selection) => void) | null | undefined, selection: Selection) => {
  try {
    applySelection?.(selection);
  } catch (error) {
    // The other views and the representation still receive the selection.
  }
};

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
 *
 * The fallback is not the last word: if it selected the elements before the diagram was ready, the arranged nodes
 * that arrive later replace the selected ones (observed on partsTreeView on a loaded machine), so the selection is
 * applied once more when the diagram reports itself ready, as long as the step is still the one being shown. A
 * step's selection is therefore applied at most twice.
 *
 * Each time the step's selection has been applied to its own diagram (a step that selects nothing counts too), the
 * diagram is asked to bring the elements into view (see WalkthroughStepFit). Never for a step without a diagram, a
 * diagram that is not displayed, or a step the reader has left.
 */
export const useShowStep = (): UseShowStepValue => {
  const { setSelection } = useSelection();
  const { displayedRepresentationMetadata, getDisplayedRepresentationHandle, getWorkbenchPanelHandles } =
    useWorkbench();
  const [pending, setPending] = useState<PendingElementSelection | null>(null);
  const pendingDiagramReady = useDiagramReady(pending?.representationId ?? null);
  const pendingDiagramArranging = useDiagramArranging(pending?.representationId ?? null);

  const displayedRepresentationId = displayedRepresentationMetadata?.id ?? null;

  /**
   * Selects the elements in the Details view and the side panel views and, when representationId is null (a step
   * without a diagram) or names the displayed representation, in the displayed representation. A late selection
   * must never replace the selection of another diagram that the reader has displayed in the meantime.
   */
  const selectElements = (elementIds: string[], representationId: string | null) => {
    const selection: Selection = { entries: elementIds.map((id) => ({ id })) };
    setSelection(selection);
    getWorkbenchPanelHandles().forEach((panelHandle) =>
      panelHandle.getWorkbenchViewHandles().forEach((viewHandle) => applyQuietly(viewHandle.applySelection, selection))
    );
    if (representationId === null || representationId === displayedRepresentationId) {
      applyQuietly(getDisplayedRepresentationHandle()?.applySelection, selection);
    }
  };

  /**
   * Applies the pending step to its diagram: selects its elements, if any, then asks the diagram, if it is the
   * displayed one, to bring them into view.
   */
  const showPendingStep = ({ representationId, elementIds }: PendingElementSelection) => {
    if (elementIds.length > 0) {
      selectElements(elementIds, representationId);
    }
    if (representationId === displayedRepresentationId) {
      requestFit(representationId, elementIds);
    }
  };

  useEffect(() => {
    if (!pending) {
      return undefined;
    }
    if (displayedRepresentationId === pending.representationId && pendingDiagramReady) {
      showPendingStep(pending);
      setPending(null);
      return undefined;
    }
    if (pending.fallbackApplied) {
      return undefined;
    }
    const selectElementsAnyway = () => {
      showPendingStep(pending);
      setPending({ ...pending, fallbackApplied: true });
    };
    const timeout = setTimeout(
      selectElementsAnyway,
      pendingDiagramArranging ? DIAGRAM_ARRANGE_TIMEOUT_MS : DIAGRAM_READY_TIMEOUT_MS
    );
    return () => clearTimeout(timeout);
  }, [pending, displayedRepresentationId, pendingDiagramReady, pendingDiagramArranging]);

  const cancelStep = () => {
    setPending(null);
    clearFitRequests();
  };

  const showStep = (step: GQLWalkthroughStep) => {
    const { representationId, selectedElementIds } = step;
    // Whatever the new step holds, nothing still waiting for an earlier step must ever be applied.
    cancelStep();
    if (representationId) {
      setSelection({ entries: [{ id: representationId }] });
      setPending({ representationId, elementIds: selectedElementIds, fallbackApplied: false });
    } else if (selectedElementIds.length > 0) {
      selectElements(selectedElementIds, null);
    }
  };

  return { showStep, cancelStep };
};

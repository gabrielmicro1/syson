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
import { DiagramToolbarActionProps } from '@eclipse-sirius/sirius-components-diagrams';
import { useReactFlow, useStoreApi } from '@xyflow/react';
import { useEffect } from 'react';
import { FIT_DURATION_MS, FIT_MAX_ZOOM, FIT_PADDING, fitMinZoom, nodeIdsToFit } from './walkthroughFitNodes';
import { finishFitRequest, useFitRequest } from './walkthroughFitRequests';
import { useDiagramReady } from './walkthroughReadyDiagrams';

/**
 * Brings the elements of the walkthrough step into view once useShowStep has selected them in this diagram.
 *
 * It is contributed to the diagram toolbar so that it runs inside the diagram, where React Flow is available; it
 * renders nothing. It waits until the diagram is ready (see WalkthroughAutoArrange), so that after a first arrange
 * the fit lands on the final positions, then fits the viewport to the nodes that draw the step's elements, or to the
 * whole diagram when none of them is drawn, zooming out below the normal floor when they would not all be in view
 * (see fitMinZoom). It only moves the viewport: nodes stay where they are and nothing is
 * sent to the server.
 */
export const WalkthroughStepFit = ({ diagramId }: DiagramToolbarActionProps) => {
  const fitRequest = useFitRequest(diagramId);
  const ready = useDiagramReady(diagramId);
  const store = useStoreApi();
  const { fitView, getNodes, getEdges, getNodesBounds } = useReactFlow();

  useEffect(() => {
    if (!fitRequest || !ready) {
      return;
    }
    finishFitRequest(diagramId, fitRequest);
    const nodeIds = nodeIdsToFit(getNodes(), getEdges(), fitRequest.elementIds);
    const nodesToFit = nodeIds.length > 0 ? nodeIds.map((id) => ({ id })) : getNodes().filter((node) => !node.hidden);
    const { width, height } = store.getState();
    fitView({
      nodes: nodesToFit,
      padding: FIT_PADDING,
      duration: FIT_DURATION_MS,
      minZoom: fitMinZoom(getNodesBounds(nodesToFit.map((node) => node.id)), { width, height }),
      maxZoom: FIT_MAX_ZOOM,
    });
  }, [diagramId, fitRequest, ready]);

  return null;
};

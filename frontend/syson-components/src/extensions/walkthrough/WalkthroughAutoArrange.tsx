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
import {
  DiagramContext,
  DiagramContextValue,
  DiagramToolbarActionProps,
  useArrangeAll,
  useLayoutConfigurations,
} from '@eclipse-sirius/sirius-components-diagrams';
import { ReactFlowState, useNodesInitialized, useStore } from '@xyflow/react';
import { useContext, useEffect, useRef } from 'react';
import { takeArrangeRequest } from './walkthroughArrangeRequests';
import { setDiagramUnarranged } from './walkthroughUnarrangedDiagrams';

/*
 * How "never laid out" is recognised (checked in the running application, Sirius Web 2026.9.5):
 *
 * The first diagram event the server sends for a diagram that was created from an imported file and never opened
 * has an empty layoutData.nodeLayoutData (layoutData.autoLaidOut is false, and stays false after "Arrange all",
 * so it cannot be used). The converters of the diagram renderer mark every node without layout data with
 * data.isNew = true, so in the React Flow store a never laid out diagram is one whose nodes are all new.
 *
 * The emptiness does not last: right after rendering that first event, the renderer of an editable diagram sends its
 * default placement to the server (layoutDiagram, cause "refresh"), and about 0.2 s later the next diagram event
 * carries layout data for every node (690 entries for partsTreeView), whose nodes are no longer new. A diagram that
 * has been displayed once is therefore laid out for good, whether or not anyone pressed "Arrange all". So the
 * decision is taken on the first state of the store that has nodes, and never again for this mounted diagram. On a
 * read-only project nothing is sent to the server, and a never laid out diagram stays one.
 *
 * Arranging must wait until that second event has been rendered: "Arrange all" passes the ELK result through the
 * Sirius layout, which ignores the computed position of every node that is still new and places it again by default.
 * Arranging the first, all-new state was tried and left the nodes of partsTreeView in a row.
 */

/**
 * True when every diagram node of the store is new, false when one is not, null while the store has none yet.
 */
const neverLaidOutSelector = (state: ReactFlowState): boolean | null => {
  const isNewFlags = state.nodes.map((node) => node.data['isNew']).filter((isNew) => typeof isNew === 'boolean');
  return isNewFlags.length === 0 ? null : isNewFlags.every((isNew) => isNew === true);
};

interface FirstLook {
  neverLaidOut: boolean;
  requested: boolean;
}

/**
 * Arranges, once, a diagram that a walkthrough step has opened and that had never been laid out when it was displayed.
 *
 * It is contributed to the diagram toolbar so that it runs inside the diagram, where React Flow and "Arrange all"
 * are available; it renders nothing. On a read-only project it never arranges and reports the diagram as not
 * arranged instead, so that the walkthrough panel can say so.
 */
export const WalkthroughAutoArrange = ({ diagramId }: DiagramToolbarActionProps) => {
  const { readOnly } = useContext<DiagramContextValue>(DiagramContext);
  const neverLaidOut = useStore(neverLaidOutSelector);
  const nodesInitialized = useNodesInitialized();
  const { arrangeAll } = useArrangeAll();
  const { layoutConfigurations } = useLayoutConfigurations();
  const firstLook = useRef<FirstLook | null>(null);
  const arrangeStarted = useRef<boolean>(false);

  useEffect(() => {
    if (firstLook.current === null && neverLaidOut !== null) {
      firstLook.current = { neverLaidOut, requested: takeArrangeRequest(diagramId) };
    }
    if (readOnly) {
      setDiagramUnarranged(diagramId, neverLaidOut === true);
    }
  }, [diagramId, neverLaidOut, readOnly]);

  useEffect(() => {
    const layoutConfiguration = layoutConfigurations[0];
    if (
      readOnly ||
      neverLaidOut !== false ||
      !nodesInitialized ||
      arrangeStarted.current ||
      !firstLook.current?.neverLaidOut ||
      !firstLook.current.requested ||
      !layoutConfiguration
    ) {
      return;
    }
    arrangeStarted.current = true;
    arrangeAll(layoutConfiguration.layoutOptions).catch(() => setDiagramUnarranged(diagramId, true));
  }, [diagramId, nodesInitialized, neverLaidOut, readOnly]);

  return null;
};

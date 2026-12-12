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
import { ReactFlowState, useNodesInitialized, useStore, useStoreApi } from '@xyflow/react';
import { useContext, useEffect, useRef } from 'react';
import { createArrangeReadiness } from './walkthroughArrangeReadiness';
import { takeArrangeRequest } from './walkthroughArrangeRequests';
import { setDiagramArranging } from './walkthroughArrangingDiagrams';
import { setDiagramReady } from './walkthroughReadyDiagrams';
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
 *
 * The diagram is reported ready only once the arranged nodes are in the React Flow store and the viewport has
 * settled, not when arrangeAll resolves (but at the latest ARRANGED_DEADLINE_MS after it resolves, for an arrange that
 * moves no node or whose follow-up diagram event never arrives). arrangeAll hands its nodes to React Flow's setNodes, which queues them until
 * the next render, so a selection applied as soon as it resolves is replaced by the arranged (unselected) nodes; this
 * was observed on fanRoomView, where selectElements ran 3 ms after arrangeAll resolved and no node stayed selected.
 * arrangeAll also starts an animated fit of the whole diagram; the diagram's reveal of the selection keeps the
 * current zoom, so revealing during that animation left fanRoomView and operatingModesView zoomed in with some
 * selected nodes outside the view.
 */

/**
 * True when every diagram node of the store is new, false when one is not, null while the store has none yet.
 */
const neverLaidOutSelector = (state: ReactFlowState): boolean | null => {
  const isNewFlags = state.nodes.map((node) => node.data['isNew']).filter((isNew) => typeof isNew === 'boolean');
  return isNewFlags.length === 0 ? null : isNewFlags.every((isNew) => isNew === true);
};

interface FirstLook {
  arrange: boolean;
}

type StoreApi = ReturnType<typeof useStoreApi>;

/**
 * How long the viewport must stay still, after the arranged nodes are in the store, before the diagram is ready.
 */
const VIEWPORT_SETTLED_MS = 300;

/**
 * Calls onSettled once the arranged nodes are in the store (a node has left the position it had when this was
 * called) and the viewport has then stayed still for VIEWPORT_SETTLED_MS, which lets the fit that arrangeAll starts
 * finish. Returns a function that stops waiting.
 */
const whenArrangedAndSettled = (store: StoreApi, onSettled: () => void): (() => void) => {
  const positionsBefore = new Map(store.getState().nodes.map((node) => [node.id, node.position]));
  const aNodeMoved = () =>
    store.getState().nodes.some((node) => {
      const before = positionsBefore.get(node.id);
      return !!before && (before.x !== node.position.x || before.y !== node.position.y);
    });
  let arranged = false;
  let transform = store.getState().transform;
  let timeout: ReturnType<typeof setTimeout> | null = null;
  const restartTimeout = () => {
    if (timeout) {
      clearTimeout(timeout);
    }
    timeout = setTimeout(() => {
      unsubscribe();
      onSettled();
    }, VIEWPORT_SETTLED_MS);
  };
  const unsubscribe = store.subscribe((state) => {
    if (!arranged && aNodeMoved()) {
      arranged = true;
      transform = state.transform;
      restartTimeout();
    } else if (arranged && state.transform !== transform) {
      transform = state.transform;
      restartTimeout();
    }
  });
  return () => {
    unsubscribe();
    if (timeout) {
      clearTimeout(timeout);
    }
  };
};

/**
 * Arranges, once, a diagram that a walkthrough step has opened and that had never been laid out when it was displayed.
 *
 * It is contributed to the diagram toolbar so that it runs inside the diagram, where React Flow and "Arrange all"
 * are available; it renders nothing. It reports the diagram as ready once its nodes are drawn and, when it arranges
 * the diagram, arranged, so that the walkthrough selects the step's elements on their final positions; until then it
 * reports the diagram as being arranged, so that the walkthrough waits longer for it. On a
 * read-only project it never arranges and reports a never laid out diagram as not arranged instead, so that the
 * walkthrough panel can say so.
 */
export const WalkthroughAutoArrange = ({ diagramId }: DiagramToolbarActionProps) => {
  const { readOnly } = useContext<DiagramContextValue>(DiagramContext);
  const store = useStoreApi();
  const neverLaidOut = useStore(neverLaidOutSelector);
  const nodesInitialized = useNodesInitialized();
  const { arrangeAll } = useArrangeAll();
  const { layoutConfigurations } = useLayoutConfigurations();
  const layoutConfiguration = layoutConfigurations[0] ?? null;
  const firstLook = useRef<FirstLook | null>(null);
  const arrangeStarted = useRef<boolean>(false);
  const stopWaiting = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (firstLook.current === null && neverLaidOut !== null) {
      const requested = takeArrangeRequest(diagramId);
      firstLook.current = { arrange: neverLaidOut && requested && !readOnly && layoutConfiguration !== null };
      setDiagramArranging(diagramId, firstLook.current.arrange);
    }
    if (readOnly) {
      setDiagramUnarranged(diagramId, neverLaidOut === true);
    }
  }, [diagramId, neverLaidOut, readOnly]);

  useEffect(() => {
    if (!firstLook.current || !nodesInitialized) {
      return;
    }
    if (!firstLook.current.arrange) {
      setDiagramReady(diagramId, true);
    } else if (!arrangeStarted.current && neverLaidOut === false && layoutConfiguration) {
      arrangeStarted.current = true;
      const markReady = () => {
        setDiagramArranging(diagramId, false);
        setDiagramReady(diagramId, true);
      };
      // Ready at most once: when the arranged nodes have arrived and the viewport has settled, or at the latest
      // ARRANGED_DEADLINE_MS after arrangeAll has resolved, or at once if it fails.
      const readiness = createArrangeReadiness(() => {
        stopSettledWait();
        markReady();
      });
      const stopSettledWait = whenArrangedAndSettled(store, readiness.ready);
      stopWaiting.current = () => {
        readiness.cancel();
        stopSettledWait();
      };
      arrangeAll(layoutConfiguration.layoutOptions).then(readiness.startDeadline, readiness.ready);
    }
  }, [diagramId, nodesInitialized, neverLaidOut]);

  useEffect(
    () => () => {
      stopWaiting.current?.();
      setDiagramArranging(diagramId, false);
      setDiagramReady(diagramId, false);
    },
    [diagramId]
  );

  return null;
};

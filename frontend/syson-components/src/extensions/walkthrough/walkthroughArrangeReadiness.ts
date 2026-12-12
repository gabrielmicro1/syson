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

/**
 * How long to wait, once arrangeAll has resolved, for the arranged nodes to arrive and the viewport to settle before
 * reporting the diagram ready anyway.
 */
export const ARRANGED_DEADLINE_MS = 2000;

export interface ArrangeReadiness {
  /**
   * Reports the diagram ready, unless it has already been reported ready or this was cancelled.
   */
  ready: () => void;
  /**
   * Starts the deadline after which the diagram is reported ready; called when arrangeAll has resolved. Starting it
   * again does nothing.
   */
  startDeadline: () => void;
  /**
   * Stops waiting: the diagram is never reported ready by this any more, and the deadline is cleared.
   */
  cancel: () => void;
}

/**
 * Reports an arranged diagram ready at most once, by whichever comes first: the diagram settling with its arranged
 * nodes (ready), or the deadline started when arrangeAll resolves. Without the deadline, a diagram whose arrange moves
 * no node, or whose follow-up diagram event never arrives, would never be reported ready: its step would wait for the
 * long fallback and its elements would never be brought into view.
 */
export const createArrangeReadiness = (onReady: () => void): ArrangeReadiness => {
  let done = false;
  let deadline: ReturnType<typeof setTimeout> | null = null;

  const clearDeadline = () => {
    if (deadline) {
      clearTimeout(deadline);
      deadline = null;
    }
  };

  const ready = () => {
    if (done) {
      return;
    }
    done = true;
    clearDeadline();
    onReady();
  };

  const startDeadline = () => {
    if (!done && !deadline) {
      deadline = setTimeout(ready, ARRANGED_DEADLINE_MS);
    }
  };

  const cancel = () => {
    done = true;
    clearDeadline();
  };

  return { ready, startDeadline, cancel };
};

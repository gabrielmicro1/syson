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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ARRANGED_DEADLINE_MS, createArrangeReadiness } from './walkthroughArrangeReadiness';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createArrangeReadiness', () => {
  it('waits 2 s after arrangeAll has resolved', () => {
    expect(ARRANGED_DEADLINE_MS).toBe(2000);
  });

  it('reports ready at the deadline when the diagram never settles', () => {
    const onReady = vi.fn();
    const readiness = createArrangeReadiness(onReady);

    vi.advanceTimersByTime(10000);
    expect(onReady).not.toHaveBeenCalled();

    readiness.startDeadline();
    vi.advanceTimersByTime(ARRANGED_DEADLINE_MS - 1);
    expect(onReady).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onReady).toHaveBeenCalledTimes(1);

    readiness.ready();
    vi.advanceTimersByTime(10000);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('reports ready once when the diagram settles before the deadline', () => {
    const onReady = vi.fn();
    const readiness = createArrangeReadiness(onReady);

    readiness.startDeadline();
    vi.advanceTimersByTime(500);
    readiness.ready();
    expect(onReady).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(10000);
    readiness.ready();
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts the deadline only once', () => {
    const onReady = vi.fn();
    const readiness = createArrangeReadiness(onReady);

    readiness.startDeadline();
    vi.advanceTimersByTime(1500);
    readiness.startDeadline();
    vi.advanceTimersByTime(500);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('never reports ready once cancelled, and clears its timer', () => {
    const onReady = vi.fn();
    const readiness = createArrangeReadiness(onReady);

    readiness.startDeadline();
    readiness.cancel();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(10000);
    readiness.ready();
    readiness.startDeadline();
    vi.advanceTimersByTime(10000);
    expect(onReady).not.toHaveBeenCalled();
  });
});

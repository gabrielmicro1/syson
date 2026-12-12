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
import { describe, expect, it } from 'vitest';
import { clearArrangeRequests, requestArrange, takeArrangeRequest } from './walkthroughArrangeRequests';

describe('walkthroughArrangeRequests', () => {
  it('has no request for a diagram that was never requested', () => {
    expect(takeArrangeRequest('never-requested')).toBe(false);
  });

  it('answers true once per request, then false', () => {
    requestArrange('d1');
    expect(takeArrangeRequest('d1')).toBe(true);
    expect(takeArrangeRequest('d1')).toBe(false);
  });

  it('keeps one request when the same diagram is requested twice before it is taken', () => {
    requestArrange('d2');
    requestArrange('d2');
    expect(takeArrangeRequest('d2')).toBe(true);
    expect(takeArrangeRequest('d2')).toBe(false);
  });

  it('leaves the requests of other diagrams untouched', () => {
    requestArrange('d3');
    requestArrange('d4');
    expect(takeArrangeRequest('d3')).toBe(true);
    expect(takeArrangeRequest('d5')).toBe(false);
    expect(takeArrangeRequest('d4')).toBe(true);
  });

  it('drops every outstanding request when cleared, and takes new requests afterwards', () => {
    requestArrange('d6');
    requestArrange('d7');
    clearArrangeRequests();
    expect(takeArrangeRequest('d6')).toBe(false);
    expect(takeArrangeRequest('d7')).toBe(false);
    requestArrange('d6');
    expect(takeArrangeRequest('d6')).toBe(true);
  });
});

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
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { WalkthroughStepText } from './WalkthroughStepText';

// The script payloads are assembled from pieces so that this file does not contain the literal call text.
const scriptCall = ['alert', '(1)'].join('');

afterEach(() => {
  cleanup();
});

describe('WalkthroughStepText', () => {
  it('renders bold Markdown as a strong element', () => {
    const { container } = render(<WalkthroughStepText text="Some **bold** text" />);

    const strong = container.querySelector('strong');
    expect(strong).not.toBeNull();
    expect(strong?.textContent).toBe('bold');
  });

  it('does not interpret raw HTML', () => {
    const { container } = render(<WalkthroughStepText text={`<img src=x onerror=${scriptCall}>`} />);

    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('[onerror]')).toBeNull();
  });

  it('does not render links with a javascript: target', () => {
    const { container } = render(<WalkthroughStepText text={`[x](javascript:${scriptCall})`} />);

    const links = Array.from(container.querySelectorAll('a'));
    expect(links.some((link) => (link.getAttribute('href') ?? '').toLowerCase().startsWith('javascript:'))).toBe(false);
  });

  it('renders links with an https: target', () => {
    const { container } = render(<WalkthroughStepText text="[the spec](https://example.com/spec)" />);

    const link = container.querySelector('a');
    expect(link?.getAttribute('href')).toBe('https://example.com/spec');
    expect(link?.textContent).toBe('the spec');
  });
});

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
import { workbenchViewContributionExtensionPoint } from '@eclipse-sirius/sirius-components-core';
import { describe, expect, it } from 'vitest';
import { sysONExtensionRegistry } from '../registry/SysONExtensionRegistry';
import { SysONExtensionRegistryMergeStrategy } from '../SysONExtensionRegistryMergeStrategy';

describe('Walkthrough view registration', () => {
  it('contributes the Walkthrough view', () => {
    const contributions = sysONExtensionRegistry.getData(workbenchViewContributionExtensionPoint)?.data ?? [];
    expect(contributions.map((contribution) => contribution.id)).toEqual(['walkthrough']);
    expect(contributions[0]?.title).toBe('Walkthrough');
  });

  it('keeps the default views when merging the view contributions', () => {
    const strategy = new SysONExtensionRegistryMergeStrategy();
    const merged = strategy.mergeDataExtensions(
      workbenchViewContributionExtensionPoint.identifier,
      { identifier: 'siriusweb', data: [{ id: 'explorer' }, { id: 'details' }] },
      { identifier: 'syson', data: [{ id: 'walkthrough' }] }
    );
    expect(merged.data.map((contribution: { id: string }) => contribution.id)).toEqual([
      'explorer',
      'details',
      'walkthrough',
    ]);
  });
});

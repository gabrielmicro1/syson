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
import { addWalkthroughToRightPanel } from './walkthroughWorkbenchConfigurationLink';

const workbenchConfigurationResult = (rightViews: string[]) => ({
  data: {
    viewer: {
      editingContext: {
        workbenchConfiguration: {
          mainPanel: null,
          workbenchPanels: [
            { id: 'left', isOpen: true, views: [{ id: 'explorer', isActive: true }] },
            { id: 'right', isOpen: true, views: rightViews.map((id) => ({ id, isActive: id === 'details' })) },
          ],
        },
      },
    },
  },
});

const viewIds = (result: any, side: string): string[] =>
  result.data.viewer.editingContext.workbenchConfiguration.workbenchPanels
    .find((panel: any) => panel.id === side)
    .views.map((view: any) => view.id);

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

  it('adds the Walkthrough view at the end of the right panel and leaves the other views', () => {
    const result = addWalkthroughToRightPanel(workbenchConfigurationResult(['details', 'query']));

    expect(viewIds(result, 'right')).toEqual(['details', 'query', 'walkthrough']);
    expect(viewIds(result, 'left')).toEqual(['explorer']);
  });

  it('does not add the Walkthrough view twice', () => {
    const result = addWalkthroughToRightPanel(workbenchConfigurationResult(['details', 'walkthrough']));

    expect(viewIds(result, 'right')).toEqual(['details', 'walkthrough']);
  });
});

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
import { ApolloLink, FetchResult } from '@apollo/client';

export const WALKTHROUGH_VIEW_ID = 'walkthrough';

const WORKBENCH_CONFIGURATION_OPERATION_NAME = 'getWorkbenchConfiguration';

const RIGHT_PANEL_ID = 'right';

interface ViewConfiguration {
  __typename?: string;
  id: string;
  isActive: boolean;
}

interface SidePanelConfiguration {
  id: string;
  views: ViewConfiguration[];
}

/**
 * Sirius Web places a workbench view on the left or the right only if the workbench configuration served by the
 * backend lists its id in that side panel; the view contribution alone does not show anywhere. The default
 * configuration lists only the Sirius Web views, so this adds the Walkthrough view, inactive, at the end of the
 * right panel of every workbench configuration received. The other views are left as they are.
 */
export const addWalkthroughToRightPanel = (result: FetchResult): FetchResult => {
  const workbenchConfiguration = (result.data as any)?.viewer?.editingContext?.workbenchConfiguration;
  const workbenchPanels: SidePanelConfiguration[] | undefined = workbenchConfiguration?.workbenchPanels;
  if (!Array.isArray(workbenchPanels)) {
    return result;
  }
  const newWorkbenchPanels = workbenchPanels.map((panel) => {
    if (!panel || panel.id !== RIGHT_PANEL_ID || panel.views.some((view) => view?.id === WALKTHROUGH_VIEW_ID)) {
      return panel;
    }
    const walkthroughView: ViewConfiguration = {
      __typename: 'DefaultViewConfiguration',
      id: WALKTHROUGH_VIEW_ID,
      isActive: false,
    };
    return { ...panel, views: [...panel.views, walkthroughView] };
  });
  const data = result.data as any;
  return {
    ...result,
    data: {
      ...data,
      viewer: {
        ...data.viewer,
        editingContext: {
          ...data.viewer.editingContext,
          workbenchConfiguration: { ...workbenchConfiguration, workbenchPanels: newWorkbenchPanels },
        },
      },
    },
  };
};

export const walkthroughWorkbenchConfigurationLink = new ApolloLink((operation, forward) => {
  if (operation.operationName !== WORKBENCH_CONFIGURATION_OPERATION_NAME) {
    return forward(operation);
  }
  return forward(operation).map(addWalkthroughToRightPanel);
});

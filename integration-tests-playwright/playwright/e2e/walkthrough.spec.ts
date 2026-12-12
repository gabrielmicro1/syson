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
import { expect, test, type Page } from '@playwright/test';
import { PlaywrightDetails } from '../helpers/PlaywrightDetails';
import { PlaywrightExplorer } from '../helpers/PlaywrightExplorer';
import { PlaywrightNode } from '../helpers/PlaywrightNode';
import { PlaywrightProject } from '../helpers/PlaywrightProject';

const openWalkthroughView = async (page: Page) => {
  await page.getByTestId('sidebar-right').getByTestId('viewselector-Walkthrough').click();
  const walkthroughView = page.getByTestId('view-Walkthrough');
  await expect(walkthroughView).toBeVisible();
  return walkthroughView;
};

test.describe('walkthrough', () => {
  let projectId;
  test.beforeEach(async ({ page, request }) => {
    const project = await new PlaywrightProject(request).createSysMLV2Project('walkthrough');
    projectId = project.projectId;
    await page.goto(`/projects/${projectId}/edit`);

    const playwrightExplorer = new PlaywrightExplorer(page);
    await playwrightExplorer.uploadDocument('WalkthroughModel.sysml');
    await expect(
      playwrightExplorer.explorerLocator.locator('[data-treeitemlabel="WalkthroughModel.sysml"]')
    ).toBeVisible();
  });

  test.afterEach(async ({ request }) => {
    await new PlaywrightProject(request).deleteProject(projectId);
  });

  test('WHEN a walkthrough is uploaded from the panel THEN its steps open the view, select the element and the position survives a reload', async ({
    page,
  }) => {
    let walkthroughView = await openWalkthroughView(page);
    await expect(walkthroughView.getByText('This project has no walkthrough.')).toBeVisible();

    const fileChooserPromise = page.waitForEvent('filechooser');
    await walkthroughView.getByRole('button', { name: 'Upload walkthrough' }).click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles('./playwright/resources/WalkthroughModel.walkthrough.json');

    await expect(walkthroughView.getByText('Step 1 of 2')).toBeVisible();
    await expect(walkthroughView.getByText('Not found in the model:')).toHaveCount(0);

    await walkthroughView.getByRole('button', { name: 'Next' }).click();
    await expect(walkthroughView.getByText('Step 2 of 2')).toBeVisible();

    // Step 2 opens the diagram of the view `overview` and selects the part `gearbox`.
    await expect(page.getByTestId('representation-tab-overview')).toBeVisible();
    const gearboxNode = new PlaywrightNode(page, 'gearbox', 'List');
    const engineNode = new PlaywrightNode(page, 'engine', 'List');
    await expect(gearboxNode.nodeLocator).toContainClass('selected');
    await expect(engineNode.nodeLocator).not.toContainClass('selected');
    const details = new PlaywrightDetails(page);
    await expect(details.detailsLocator.getByTestId('input-Declared Name')).toHaveValue('gearbox');

    // The side panel views are closed after a reload; the remembered step shows once the view is opened again.
    await page.reload();
    walkthroughView = await openWalkthroughView(page);
    await expect(walkthroughView.getByText('Step 2 of 2')).toBeVisible();
  });
});

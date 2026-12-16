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
package org.eclipse.syson.application.chat;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;

import org.eclipse.sirius.components.collaborative.workbenchconfiguration.api.IWorkbenchConfigurationCustomizer;
import org.eclipse.sirius.components.collaborative.workbenchconfiguration.dto.DefaultViewConfiguration;
import org.eclipse.sirius.components.collaborative.workbenchconfiguration.dto.IViewConfiguration;
import org.eclipse.sirius.components.collaborative.workbenchconfiguration.dto.WorkbenchConfiguration;
import org.eclipse.sirius.components.collaborative.workbenchconfiguration.dto.WorkbenchSidePanelConfiguration;
import org.springframework.stereotype.Service;

/**
 * Places the Chat view in the right side panel of the workbench.
 *
 * <p>
 * The workbench shows a view contributed by the frontend only if the workbench configuration lists its id in a side
 * panel. This customizer returns the configuration it is given with a {@code chat} view appended, inactive, after
 * the views of the right panel, so its icon appears in the right sidebar and the view opens when the reader clicks it.
 * The configuration is returned unchanged when it already lists the view in any panel or has no right panel. The given
 * configuration is never modified.
 * </p>
 *
 * @author micro1
 */
@Service
public class ChatWorkbenchConfigurationCustomizer implements IWorkbenchConfigurationCustomizer {

    /**
     * The id of the Chat view, as contributed by the frontend.
     */
    public static final String CHAT_VIEW_ID = "chat";

    private static final String RIGHT_PANEL_ID = "right";

    @Override
    public WorkbenchConfiguration customize(String editingContextId, WorkbenchConfiguration workbenchConfiguration) {
        WorkbenchConfiguration result = workbenchConfiguration;
        if (workbenchConfiguration != null && workbenchConfiguration.workbenchPanels() != null) {
            List<WorkbenchSidePanelConfiguration> panels = workbenchConfiguration.workbenchPanels();
            boolean hasRightPanel = panels.stream().anyMatch(this::isRightPanel);
            if (hasRightPanel && !this.listsChatView(panels)) {
                result = new WorkbenchConfiguration(workbenchConfiguration.mainPanel(), this.appendToRightPanel(panels));
            }
        }
        return result;
    }

    private boolean listsChatView(List<WorkbenchSidePanelConfiguration> panels) {
        return panels.stream()
                .filter(Objects::nonNull)
                .map(WorkbenchSidePanelConfiguration::views)
                .filter(Objects::nonNull)
                .flatMap(List::stream)
                .anyMatch(view -> view != null && CHAT_VIEW_ID.equals(view.id()));
    }

    private List<WorkbenchSidePanelConfiguration> appendToRightPanel(List<WorkbenchSidePanelConfiguration> panels) {
        List<WorkbenchSidePanelConfiguration> newPanels = new ArrayList<>();
        for (WorkbenchSidePanelConfiguration panel : panels) {
            if (this.isRightPanel(panel)) {
                List<IViewConfiguration> views = new ArrayList<>();
                if (panel.views() != null) {
                    views.addAll(panel.views());
                }
                views.add(new DefaultViewConfiguration(CHAT_VIEW_ID, false));
                newPanels.add(new WorkbenchSidePanelConfiguration(panel.id(), panel.isOpen(), Collections.unmodifiableList(views)));
            } else {
                newPanels.add(panel);
            }
        }
        return Collections.unmodifiableList(newPanels);
    }

    private boolean isRightPanel(WorkbenchSidePanelConfiguration panel) {
        return panel != null && RIGHT_PANEL_ID.equals(panel.id());
    }
}

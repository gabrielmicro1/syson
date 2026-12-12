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
package org.eclipse.syson.application.walkthrough;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.eclipse.sirius.components.collaborative.workbenchconfiguration.dto.DefaultViewConfiguration;
import org.eclipse.sirius.components.collaborative.workbenchconfiguration.dto.IViewConfiguration;
import org.eclipse.sirius.components.collaborative.workbenchconfiguration.dto.WorkbenchConfiguration;
import org.eclipse.sirius.components.collaborative.workbenchconfiguration.dto.WorkbenchMainPanelConfiguration;
import org.eclipse.sirius.components.collaborative.workbenchconfiguration.dto.WorkbenchRepresentationEditorConfiguration;
import org.eclipse.sirius.components.collaborative.workbenchconfiguration.dto.WorkbenchSidePanelConfiguration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Tests of {@link WalkthroughWorkbenchConfigurationCustomizer}.
 *
 * @author micro1
 */
public class WalkthroughWorkbenchConfigurationCustomizerTests {

    private static final String EDITING_CONTEXT_ID = "editingContextId";

    private static final String WALKTHROUGH = "walkthrough";

    private static final String LEFT = "left";

    private static final String RIGHT = "right";

    private static final WorkbenchMainPanelConfiguration MAIN_PANEL = new WorkbenchMainPanelConfiguration("main", List.of());

    private final WalkthroughWorkbenchConfigurationCustomizer customizer = new WalkthroughWorkbenchConfigurationCustomizer();

    @DisplayName("GIVEN the default configuration, WHEN it is customized, THEN the walkthrough view is appended once, inactive, to the right panel and nothing else changes")
    @Test
    public void testAppendedToRightPanel() {
        WorkbenchMainPanelConfiguration mainPanel = new WorkbenchMainPanelConfiguration("main", List.of(new WorkbenchRepresentationEditorConfiguration("representationId", true)));
        WorkbenchSidePanelConfiguration left = new WorkbenchSidePanelConfiguration(LEFT, true, List.of(new DefaultViewConfiguration("explorer", true), new DefaultViewConfiguration("search", false)));
        WorkbenchSidePanelConfiguration right = new WorkbenchSidePanelConfiguration(RIGHT, false, List.of(new DefaultViewConfiguration("details", true), new DefaultViewConfiguration("query", false)));
        WorkbenchConfiguration input = new WorkbenchConfiguration(mainPanel, List.of(left, right));

        WorkbenchConfiguration result = this.customizer.customize(EDITING_CONTEXT_ID, input);

        assertThat(result.mainPanel()).isEqualTo(mainPanel);
        assertThat(result.workbenchPanels()).hasSize(2);
        assertThat(result.workbenchPanels().get(0)).isEqualTo(left);
        WorkbenchSidePanelConfiguration newRight = result.workbenchPanels().get(1);
        assertThat(newRight.id()).isEqualTo(RIGHT);
        assertThat(newRight.isOpen()).isFalse();
        assertThat(newRight.views()).extracting(IViewConfiguration::id).containsExactly("details", "query", WALKTHROUGH);
        assertThat(newRight.views().get(0).isActive()).isTrue();
        assertThat(newRight.views().get(2).isActive()).isFalse();

        assertThat(input.workbenchPanels().get(1).views()).extracting(IViewConfiguration::id).containsExactly("details", "query");
    }

    @DisplayName("GIVEN a configuration that already lists the walkthrough view, WHEN it is customized, THEN it is returned unchanged")
    @Test
    public void testIdempotent() {
        WorkbenchSidePanelConfiguration left = new WorkbenchSidePanelConfiguration(LEFT, true, List.of(new DefaultViewConfiguration(WALKTHROUGH, true)));
        WorkbenchSidePanelConfiguration right = new WorkbenchSidePanelConfiguration(RIGHT, true, List.of(new DefaultViewConfiguration("details", true)));
        WorkbenchConfiguration input = new WorkbenchConfiguration(MAIN_PANEL, List.of(left, right));

        assertThat(this.customizer.customize(EDITING_CONTEXT_ID, input)).isSameAs(input);

        WorkbenchConfiguration once = this.customizer.customize(EDITING_CONTEXT_ID, new WorkbenchConfiguration(MAIN_PANEL, List.of(right)));
        assertThat(this.customizer.customize(EDITING_CONTEXT_ID, once)).isSameAs(once);
        assertThat(once.workbenchPanels().get(0).views()).extracting(IViewConfiguration::id).containsExactly("details", WALKTHROUGH);
    }

    @DisplayName("GIVEN a configuration without a right panel, WHEN it is customized, THEN it is returned unchanged")
    @Test
    public void testWithoutRightPanel() {
        WorkbenchSidePanelConfiguration left = new WorkbenchSidePanelConfiguration(LEFT, true, List.of(new DefaultViewConfiguration("explorer", true)));
        WorkbenchConfiguration input = new WorkbenchConfiguration(MAIN_PANEL, List.of(left));

        assertThat(this.customizer.customize(EDITING_CONTEXT_ID, input)).isSameAs(input);
    }

    @DisplayName("GIVEN no configuration or no panels, WHEN it is customized, THEN it is returned unchanged without an error")
    @Test
    public void testNullConfiguration() {
        assertThat(this.customizer.customize(EDITING_CONTEXT_ID, null)).isNull();
        WorkbenchConfiguration withoutPanels = new WorkbenchConfiguration(MAIN_PANEL, List.of());
        assertThat(this.customizer.customize(EDITING_CONTEXT_ID, withoutPanels)).isSameAs(withoutPanels);
    }
}

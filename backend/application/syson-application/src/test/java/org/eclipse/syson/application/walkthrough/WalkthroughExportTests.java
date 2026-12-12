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

import com.jayway.jsonpath.JsonPath;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.function.Function;

import org.eclipse.emf.ecore.EObject;
import org.eclipse.sirius.components.core.api.IEditingContext;
import org.eclipse.sirius.components.core.api.IInput;
import org.eclipse.sirius.components.core.api.IObjectSearchService;
import org.eclipse.sirius.components.core.api.IPayload;
import org.eclipse.sirius.components.core.api.SuccessPayload;
import org.eclipse.sirius.components.emf.services.api.IEMFEditingContext;
import org.eclipse.sirius.components.graphql.tests.ExecuteEditingContextFunctionInput;
import org.eclipse.sirius.components.graphql.tests.ExecuteEditingContextFunctionRunner;
import org.eclipse.sirius.components.graphql.tests.ExecuteEditingContextFunctionSuccessPayload;
import org.eclipse.sirius.web.tests.services.api.IGivenInitialServerState;
import org.eclipse.syson.AbstractIntegrationTests;
import org.eclipse.syson.application.data.NewObjectAsTextProjectData;
import org.eclipse.syson.application.imports.MutationInsertTextualSysMLv2DataRunner;
import org.eclipse.syson.application.walkthrough.dto.UploadWalkthroughInput;
import org.eclipse.syson.application.walkthrough.dto.UploadWalkthroughSuccessPayload;
import org.eclipse.syson.sysml.dto.InsertTextualSysMLv2Input;
import org.eclipse.syson.sysml.export.SysMLv2DocumentExporter;
import org.eclipse.syson.tests.api.GivenSysONServer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;

/**
 * Checks that a walkthrough stays out of the model: the SysML export of the project is the same with and without one.
 *
 * @author micro1
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
public class WalkthroughExportTests extends AbstractIntegrationTests {

    private static final String EDITING_CONTEXT_ID = NewObjectAsTextProjectData.EDITING_CONTEXT_ID;

    private static final String MODEL = """
            package Walk {
                view iv : StandardViewDefinitions::InterconnectionView;
                view gv;
                part partA;
                part partB;
            }
            """;

    private static final String WALKTHROUGH = """
            {
              "version": 1,
              "title": "Walk",
              "steps": [
                { "title": "Interconnection", "text": "Part A.", "view": "Root::Walk::iv", "select": ["Root::Walk::partA"] },
                { "title": "General", "text": "Part B.", "view": "Root::Walk::gv", "select": ["Root::Walk::partB"] }
              ]
            }
            """;

    @Autowired
    private IGivenInitialServerState givenInitialServerState;

    @Autowired
    private ExecuteEditingContextFunctionRunner executeEditingContextFunctionRunner;

    @Autowired
    private MutationInsertTextualSysMLv2DataRunner insertTextualSysMLv2Runner;

    @Autowired
    private MutationUploadWalkthroughRunner uploadWalkthroughRunner;

    @Autowired
    private IObjectSearchService objectSearchService;

    @Autowired
    private SysMLv2DocumentExporter exporter;

    @BeforeEach
    public void beforeEach() {
        this.givenInitialServerState.initialize();
    }

    @DisplayName("GIVEN a model with views, WHEN a walkthrough is uploaded and creates diagrams, THEN the SysML export is the same as before")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testExportUnchangedByUpload() {
        this.insertModel();
        String before = this.exportModel();
        assertThat(before).contains("partA").contains("iv");

        var result = this.uploadWalkthroughRunner.run(new UploadWalkthroughInput(UUID.randomUUID(), EDITING_CONTEXT_ID, WALKTHROUGH));
        String typename = JsonPath.read(result.data(), "$.data.uploadWalkthrough.__typename");
        assertThat(typename).isEqualTo(UploadWalkthroughSuccessPayload.class.getSimpleName());

        String after = this.exportModel();
        assertThat(after).isEqualTo(before);
        assertThat(after).doesNotContain("walkthrough").doesNotContain("Walkthrough");
    }

    private void insertModel() {
        var input = new InsertTextualSysMLv2Input(UUID.randomUUID(), EDITING_CONTEXT_ID, NewObjectAsTextProjectData.SemanticIds.ROOT_ID, MODEL);
        var result = this.insertTextualSysMLv2Runner.run(input);
        Map<String, Object> parsed = JsonPath.read(result.data(), "$.data.insertTextualSysMLv2");
        assertThat(parsed.get("__typename")).isEqualTo(SuccessPayload.class.getSimpleName());
    }

    /**
     * Exports the resource holding the project's root package to SysML text, with the exporter used by the import
     * and export tests.
     */
    private String exportModel() {
        return this.inEditingContext(String.class, editingContext -> {
            EObject root = this.objectSearchService.getObject(editingContext, NewObjectAsTextProjectData.SemanticIds.ROOT_ID)
                    .filter(EObject.class::isInstance)
                    .map(EObject.class::cast)
                    .orElseThrow();
            byte[] bytes = this.exporter.getBytes(root.eResource(), MediaType.TEXT_HTML.toString()).orElseThrow();
            return new String(bytes, StandardCharsets.UTF_8);
        });
    }

    private <T> T inEditingContext(Class<T> resultType, Function<IEMFEditingContext, T> function) {
        BiFunction<IEditingContext, IInput, IPayload> editingContextFunction = (editingContext, input) ->
                new ExecuteEditingContextFunctionSuccessPayload(input.id(), function.apply((IEMFEditingContext) editingContext));
        IPayload payload = this.executeEditingContextFunctionRunner
                .execute(new ExecuteEditingContextFunctionInput(UUID.randomUUID(), EDITING_CONTEXT_ID, editingContextFunction))
                .block(Duration.ofSeconds(30));
        assertThat(payload).isInstanceOf(ExecuteEditingContextFunctionSuccessPayload.class);
        return resultType.cast(((ExecuteEditingContextFunctionSuccessPayload) payload).result());
    }
}

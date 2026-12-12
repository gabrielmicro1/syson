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

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.function.Function;

import org.eclipse.sirius.components.core.api.ErrorPayload;
import org.eclipse.sirius.components.core.api.IEditingContext;
import org.eclipse.sirius.components.core.api.IIdentityService;
import org.eclipse.sirius.components.core.api.IInput;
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
import org.eclipse.syson.application.walkthrough.dto.DeleteWalkthroughInput;
import org.eclipse.syson.application.walkthrough.dto.UploadWalkthroughInput;
import org.eclipse.syson.application.walkthrough.dto.UploadWalkthroughSuccessPayload;
import org.eclipse.syson.sysml.Element;
import org.eclipse.syson.sysml.dto.InsertTextualSysMLv2Input;
import org.eclipse.syson.tests.api.GivenSysONServer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

/**
 * Integration tests of the walkthrough GraphQL API: the {@code walkthrough} field of {@code EditingContext} and the
 * {@code uploadWalkthrough} and {@code deleteWalkthrough} mutations.
 *
 * <p>
 * The test model is inserted as SysML text into the root package of the "NewObjectAsText" project.
 * </p>
 *
 * @author micro1
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
public class WalkthroughGraphQLTests extends AbstractIntegrationTests {

    private static final String EDITING_CONTEXT_ID = NewObjectAsTextProjectData.EDITING_CONTEXT_ID;

    private static final String MODEL = """
            package Walk {
                view iv : StandardViewDefinitions::InterconnectionView;
                part partA;
                part partB;
            }
            """;

    private static final String VIEW = "Root::Walk::iv";

    private static final String PART_A = "Root::Walk::partA";

    private static final String PART_B = "Root::Walk::partB";

    private static final String MISSING = "Root::Walk::missing";

    private static final String WALKTHROUGH = """
            {
              "version": 1,
              "title": "Walk",
              "steps": [
                {
                  "title": "The parts",
                  "text": "Part A draws air. Look at **Details**.",
                  "view": "Root::Walk::iv",
                  "select": ["Root::Walk::partA"]
                },
                {
                  "title": "Part B",
                  "text": "Part B.",
                  "select": ["Root::Walk::partB"]
                }
              ]
            }
            """;

    private static final String WALKTHROUGH_WITH_BAD_NAME = """
            {
              "version": 1,
              "title": "Walk with a bad name",
              "steps": [
                {
                  "title": "Bad",
                  "text": "One name is wrong.",
                  "select": ["Root::Walk::partA", "Root::Walk::missing"]
                }
              ]
            }
            """;

    private static final String TYPENAME = "__typename";

    private static final String TITLE = "title";

    private static final String REPRESENTATION_ID = "representationId";

    private static final String SELECTED_ELEMENT_IDS = "selectedElementIds";

    private static final String NOT_FOUND = "notFound";

    private static final String WARNINGS = "warnings";

    @Autowired
    private IGivenInitialServerState givenInitialServerState;

    @Autowired
    private ExecuteEditingContextFunctionRunner executeEditingContextFunctionRunner;

    @Autowired
    private MutationInsertTextualSysMLv2DataRunner insertTextualSysMLv2Runner;

    @Autowired
    private MutationUploadWalkthroughRunner uploadWalkthroughRunner;

    @Autowired
    private MutationDeleteWalkthroughRunner deleteWalkthroughRunner;

    @Autowired
    private WalkthroughQueryRunner walkthroughQueryRunner;

    @Autowired
    private WalkthroughRepository walkthroughRepository;

    @Autowired
    private QualifiedNameResolver qualifiedNameResolver;

    @Autowired
    private IIdentityService identityService;

    @BeforeEach
    public void beforeEach() {
        this.givenInitialServerState.initialize();
    }

    @DisplayName("GIVEN a project with no walkthrough, WHEN the walkthrough is queried, THEN it is null")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testQueryWithoutWalkthrough() {
        assertThat(this.queryWalkthrough()).isNull();
    }

    @DisplayName("GIVEN a project, WHEN a walkthrough is uploaded, THEN it succeeds and the query returns its resolved steps")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testUploadThenQuery() {
        this.insertModel();

        Map<String, Object> payload = this.upload(WALKTHROUGH);

        assertThat(payload.get(TYPENAME)).isEqualTo(UploadWalkthroughSuccessPayload.class.getSimpleName());
        assertThat(this.strings(payload, NOT_FOUND)).isEmpty();
        assertThat(this.strings(payload, WARNINGS)).isEmpty();

        Map<String, Object> walkthrough = this.queryWalkthrough();
        assertThat(walkthrough).isNotNull();
        assertThat(walkthrough.get(TITLE)).isEqualTo("Walk");
        List<Map<String, Object>> steps = this.steps(walkthrough);
        assertThat(steps).hasSize(2);

        Map<String, Object> first = steps.get(0);
        assertThat(first.get(TITLE)).isEqualTo("The parts");
        assertThat(first.get("text")).isEqualTo("Part A draws air. Look at **Details**.");
        assertThat(first.get(REPRESENTATION_ID)).isNotNull();
        assertThat(this.strings(first, SELECTED_ELEMENT_IDS)).containsExactly(this.idOf(PART_A));
        assertThat(this.strings(first, NOT_FOUND)).isEmpty();

        Map<String, Object> second = steps.get(1);
        assertThat(second.get(TITLE)).isEqualTo("Part B");
        assertThat(second.get(REPRESENTATION_ID)).isNull();
        assertThat(this.strings(second, SELECTED_ELEMENT_IDS)).containsExactly(this.idOf(PART_B));
        assertThat(this.strings(second, NOT_FOUND)).isEmpty();
    }

    @DisplayName("GIVEN a walkthrough with a name that is not in the model, WHEN it is uploaded, THEN it succeeds and the name is reported as not found")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testUploadWithBadName() {
        this.insertModel();

        Map<String, Object> payload = this.upload(WALKTHROUGH_WITH_BAD_NAME);

        assertThat(payload.get(TYPENAME)).isEqualTo(UploadWalkthroughSuccessPayload.class.getSimpleName());
        assertThat(this.strings(payload, NOT_FOUND)).containsExactly(MISSING);

        List<Map<String, Object>> steps = this.steps(this.queryWalkthrough());
        assertThat(steps).hasSize(1);
        assertThat(this.strings(steps.get(0), SELECTED_ELEMENT_IDS)).containsExactly(this.idOf(PART_A));
        assertThat(this.strings(steps.get(0), NOT_FOUND)).containsExactly(MISSING);
    }

    @DisplayName("GIVEN a project with a walkthrough, WHEN text that is not JSON is uploaded, THEN an error is returned and the previous walkthrough is kept")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testUploadInvalidKeepsPrevious() {
        this.insertModel();
        assertThat(this.upload(WALKTHROUGH).get(TYPENAME)).isEqualTo(UploadWalkthroughSuccessPayload.class.getSimpleName());

        Map<String, Object> payload = this.upload("not json");

        assertThat(payload.get(TYPENAME)).isEqualTo(ErrorPayload.class.getSimpleName());
        List<Map<String, Object>> messages = JsonPath.read(payload, "$.messages");
        assertThat(messages).isNotEmpty();
        assertThat(messages).allSatisfy(message -> assertThat(message.get("level")).isEqualTo("ERROR"));
        assertThat(messages).anySatisfy(message -> assertThat((String) message.get("body")).contains("not valid JSON"));

        Map<String, Object> walkthrough = this.queryWalkthrough();
        assertThat(walkthrough).isNotNull();
        assertThat(walkthrough.get(TITLE)).isEqualTo("Walk");
        assertThat(this.steps(walkthrough)).hasSize(2);
    }

    @DisplayName("GIVEN a project with a walkthrough, WHEN another walkthrough is uploaded, THEN the query returns the second")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testUploadTwiceReplaces() {
        this.insertModel();
        this.upload(WALKTHROUGH);

        Map<String, Object> payload = this.upload(WALKTHROUGH_WITH_BAD_NAME);

        assertThat(payload.get(TYPENAME)).isEqualTo(UploadWalkthroughSuccessPayload.class.getSimpleName());
        Map<String, Object> walkthrough = this.queryWalkthrough();
        assertThat(walkthrough.get(TITLE)).isEqualTo("Walk with a bad name");
        assertThat(this.steps(walkthrough)).hasSize(1);
    }

    @DisplayName("GIVEN a project with a walkthrough, WHEN it is deleted twice, THEN both deletions succeed and the query returns null")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testDeleteIsIdempotent() {
        this.insertModel();
        this.upload(WALKTHROUGH);
        assertThat(this.queryWalkthrough()).isNotNull();

        assertThat(this.delete().get(TYPENAME)).isEqualTo(SuccessPayload.class.getSimpleName());
        assertThat(this.queryWalkthrough()).isNull();

        assertThat(this.delete().get(TYPENAME)).isEqualTo(SuccessPayload.class.getSimpleName());
        assertThat(this.queryWalkthrough()).isNull();
    }

    @DisplayName("GIVEN an uploaded walkthrough, WHEN a selected element is renamed in the model, THEN its step lists the old name as not found and the other steps are unchanged")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testRenameSelectedElement() {
        this.insertModel();
        this.upload(WALKTHROUGH);
        List<Map<String, Object>> stepsBefore = this.steps(this.queryWalkthrough());

        this.inEditingContext(Boolean.class, editingContext -> {
            Element partA = this.qualifiedNameResolver.resolve(editingContext, PART_A).orElseThrow();
            partA.setDeclaredName("partRenamed");
            return Boolean.TRUE;
        });

        List<Map<String, Object>> stepsAfter = this.steps(this.queryWalkthrough());
        assertThat(stepsAfter).hasSize(2);
        Map<String, Object> first = stepsAfter.get(0);
        assertThat(this.strings(first, NOT_FOUND)).containsExactly(PART_A);
        assertThat(this.strings(first, SELECTED_ELEMENT_IDS)).isEmpty();
        assertThat(first.get(REPRESENTATION_ID)).isEqualTo(stepsBefore.get(0).get(REPRESENTATION_ID));
        assertThat(stepsAfter.get(1)).isEqualTo(stepsBefore.get(1));
    }

    @DisplayName("GIVEN an editing context id that is not a UUID, WHEN a walkthrough is uploaded or deleted, THEN an error is returned")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testNonUuidEditingContextId() {
        var uploadResult = this.uploadWalkthroughRunner.run(new UploadWalkthroughInput(UUID.randomUUID(), "not-a-uuid", WALKTHROUGH));
        String uploadTypename = JsonPath.read(uploadResult.data(), "$.data.uploadWalkthrough.__typename");
        assertThat(uploadTypename).isEqualTo(ErrorPayload.class.getSimpleName());

        var deleteResult = this.deleteWalkthroughRunner.run(new DeleteWalkthroughInput(UUID.randomUUID(), "not-a-uuid"));
        String deleteTypename = JsonPath.read(deleteResult.data(), "$.data.deleteWalkthrough.__typename");
        assertThat(deleteTypename).isEqualTo(ErrorPayload.class.getSimpleName());
    }

    @DisplayName("GIVEN stored walkthrough text that does not parse, WHEN the walkthrough is queried, THEN the response carries an error and no walkthrough")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testQueryWithUnparseableStoredText() {
        this.walkthroughRepository.save(UUID.fromString(EDITING_CONTEXT_ID), "not json");

        var result = this.walkthroughQueryRunner.run(Map.of("editingContextId", EDITING_CONTEXT_ID));
        Map<String, Object> response = JsonPath.read(result.data(), "$");
        List<Map<String, Object>> errors = JsonPath.read(response, "$.errors");
        assertThat(errors).isNotEmpty();
        List<String> errorPath = JsonPath.read(errors.get(0), "$.path");
        assertThat(errorPath).containsExactly("viewer", "editingContext", "walkthrough");
        Object walkthrough = JsonPath.read(response, "$.data.viewer.editingContext.walkthrough");
        assertThat(walkthrough).isNull();
    }

    private void insertModel() {
        var input = new InsertTextualSysMLv2Input(UUID.randomUUID(), EDITING_CONTEXT_ID, NewObjectAsTextProjectData.SemanticIds.ROOT_ID, MODEL);
        var result = this.insertTextualSysMLv2Runner.run(input);
        Map<String, Object> parsed = JsonPath.read(result.data(), "$.data.insertTextualSysMLv2");
        assertThat(parsed.get(TYPENAME)).isEqualTo(SuccessPayload.class.getSimpleName());
    }

    private Map<String, Object> upload(String content) {
        var result = this.uploadWalkthroughRunner.run(new UploadWalkthroughInput(UUID.randomUUID(), EDITING_CONTEXT_ID, content));
        Map<String, Object> payload = JsonPath.read(result.data(), "$.data.uploadWalkthrough");
        assertThat(payload).isNotNull();
        return payload;
    }

    private Map<String, Object> delete() {
        var result = this.deleteWalkthroughRunner.run(new DeleteWalkthroughInput(UUID.randomUUID(), EDITING_CONTEXT_ID));
        Map<String, Object> payload = JsonPath.read(result.data(), "$.data.deleteWalkthrough");
        assertThat(payload).isNotNull();
        return payload;
    }

    private Map<String, Object> queryWalkthrough() {
        var result = this.walkthroughQueryRunner.run(Map.of("editingContextId", EDITING_CONTEXT_ID));
        Map<String, Object> response = JsonPath.read(result.data(), "$");
        assertThat(response.get("errors")).isNull();
        Map<String, Object> editingContext = JsonPath.read(response, "$.data.viewer.editingContext");
        assertThat(editingContext).containsKey("walkthrough");
        return JsonPath.read(editingContext, "$.walkthrough");
    }

    private List<Map<String, Object>> steps(Map<String, Object> walkthrough) {
        assertThat(walkthrough).isNotNull();
        return JsonPath.read(walkthrough, "$.steps");
    }

    private List<String> strings(Map<String, Object> map, String key) {
        return JsonPath.read(map, "$." + key);
    }

    private String idOf(String qualifiedName) {
        return this.inEditingContext(String.class, editingContext -> this.identityService.getId(this.qualifiedNameResolver.resolve(editingContext, qualifiedName).orElseThrow()));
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

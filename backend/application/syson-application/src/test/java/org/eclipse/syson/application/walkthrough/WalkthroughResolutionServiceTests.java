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
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BiFunction;
import java.util.function.Function;

import org.eclipse.emf.ecore.util.EcoreUtil;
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
import org.eclipse.syson.application.walkthrough.dto.ResolvedWalkthrough;
import org.eclipse.syson.application.walkthrough.dto.ResolvedWalkthroughStep;
import org.eclipse.syson.diagram.services.DiagramMutationDiagramService;
import org.eclipse.syson.sysml.Element;
import org.eclipse.syson.sysml.dto.InsertTextualSysMLv2Input;
import org.eclipse.syson.tests.api.GivenSysONServer;
import org.eclipse.syson.util.SysONRepresentationDescriptionIdentifiers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Integration tests for {@link WalkthroughResolutionService} and {@link WalkthroughDiagramService}.
 *
 * <p>
 * The test model is inserted as SysML text into the root package of the "NewObjectAsText" project, inside its editing
 * context. Every service call runs inside that editing context. Diagrams are counted in the database.
 * </p>
 *
 * @author micro1
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
public class WalkthroughResolutionServiceTests extends AbstractIntegrationTests {

    private static final String EDITING_CONTEXT_ID = NewObjectAsTextProjectData.EDITING_CONTEXT_ID;

    private static final String MODEL = """
            package Walk {
                view ivWithDiagram : StandardViewDefinitions::InterconnectionView;
                view ivNoDiagram : StandardViewDefinitions::InterconnectionView;
                view def CustomView;
                view customView : CustomView;
                view untypedView;
                part partA;
                part partB;
            }
            """;

    private static final String IV_WITH_DIAGRAM = "Root::Walk::ivWithDiagram";

    private static final String IV_NO_DIAGRAM = "Root::Walk::ivNoDiagram";

    private static final String CUSTOM_VIEW = "Root::Walk::customView";

    private static final String UNTYPED_VIEW = "Root::Walk::untypedView";

    private static final String PART_A = "Root::Walk::partA";

    private static final String PART_B = "Root::Walk::partB";

    private static final String MISSING = "Root::Walk::missing";

    @Autowired
    private IGivenInitialServerState givenInitialServerState;

    @Autowired
    private ExecuteEditingContextFunctionRunner executeEditingContextFunctionRunner;

    @Autowired
    private MutationInsertTextualSysMLv2DataRunner insertTextualSysMLv2Runner;

    @Autowired
    private WalkthroughResolutionService walkthroughResolutionService;

    @Autowired
    private QualifiedNameResolver qualifiedNameResolver;

    @Autowired
    private DiagramMutationDiagramService diagramMutationDiagramService;

    @Autowired
    private IIdentityService identityService;

    @Autowired
    private JdbcClient jdbcClient;

    @BeforeEach
    public void beforeEach() {
        this.givenInitialServerState.initialize();
    }

    @DisplayName("GIVEN a view with a diagram and two parts, WHEN a step naming them is resolved, THEN the diagram id and both element ids are returned")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testResolveViewAndSelection() {
        this.insertModel();
        String diagramId = this.createDiagramInFixture(IV_WITH_DIAGRAM);

        ResolvedWalkthroughStep step = this.resolveSingleStep(IV_WITH_DIAGRAM, List.of(PART_A, PART_B));

        assertThat(step.title()).isEqualTo("step");
        assertThat(step.text()).isEqualTo("text");
        assertThat(step.representationId()).isEqualTo(diagramId);
        assertThat(step.selectedElementIds()).containsExactly(this.idOf(PART_A), this.idOf(PART_B));
        assertThat(step.notFound()).isEmpty();
    }

    @DisplayName("GIVEN a view with two diagrams, WHEN a step naming it is resolved, THEN the oldest diagram is returned")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testResolveUsesOldestDiagram() {
        this.insertModel();
        this.createDiagramInFixture(IV_WITH_DIAGRAM);
        this.createDiagramInFixture(IV_WITH_DIAGRAM);
        List<String> diagramIdsByAge = this.diagramIdsByAge(this.idOf(IV_WITH_DIAGRAM));
        assertThat(diagramIdsByAge).hasSize(2);

        ResolvedWalkthroughStep step = this.resolveSingleStep(IV_WITH_DIAGRAM, List.of());

        assertThat(step.representationId()).isEqualTo(diagramIdsByAge.get(0));
    }

    @DisplayName("GIVEN a step with one good and one bad select name, WHEN it is resolved, THEN one id is returned and the bad name is not found")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testResolveWithBadSelectName() {
        this.insertModel();

        ResolvedWalkthroughStep step = this.resolveSingleStep(null, List.of(PART_A, MISSING));

        assertThat(step.representationId()).isNull();
        assertThat(step.selectedElementIds()).containsExactly(this.idOf(PART_A));
        assertThat(step.notFound()).containsExactly(MISSING);
    }

    @DisplayName("GIVEN a step naming the same missing name as its view and twice in its selection, WHEN it is resolved, THEN the name is not found once")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testResolveListsEachMissingNameOnce() {
        this.insertModel();

        ResolvedWalkthroughStep step = this.resolveSingleStep(MISSING, List.of(MISSING, PART_A, PART_B + "x", MISSING, PART_B + "x"));

        assertThat(step.selectedElementIds()).containsExactly(this.idOf(PART_A));
        assertThat(step.notFound()).containsExactly(MISSING, PART_B + "x");
    }

    @DisplayName("GIVEN a step whose view names a part usage, WHEN it is resolved, THEN it has no diagram and the view name is not found")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testResolveViewNamingPartUsage() {
        this.insertModel();

        ResolvedWalkthroughStep step = this.resolveSingleStep(PART_A, List.of(PART_B));

        assertThat(step.representationId()).isNull();
        assertThat(step.selectedElementIds()).containsExactly(this.idOf(PART_B));
        assertThat(step.notFound()).containsExactly(PART_A);
    }

    @DisplayName("GIVEN an Interconnection view with no diagram, WHEN ensureDiagrams is called twice, THEN one Interconnection diagram is created the first time only")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testEnsureDiagramsCreatesOnce() {
        this.insertModel();
        String viewId = this.idOf(IV_NO_DIAGRAM);
        long countBefore = this.representationCount();
        WalkthroughDocument document = this.document(IV_NO_DIAGRAM, List.of());

        boolean created = this.inEditingContext(editingContext -> this.walkthroughResolutionService.ensureDiagrams(editingContext, document));

        assertThat(created).isTrue();
        assertThat(this.representationCount()).isEqualTo(countBefore + 1);
        assertThat(this.descriptionIdsOfDiagramsOn(viewId)).containsExactly(SysONRepresentationDescriptionIdentifiers.INTERCONNECTION_VIEW_DIAGRAM_DESCRIPTION_ID);

        boolean createdAgain = this.inEditingContext(editingContext -> this.walkthroughResolutionService.ensureDiagrams(editingContext, document));

        assertThat(createdAgain).isFalse();
        assertThat(this.representationCount()).isEqualTo(countBefore + 1);
        ResolvedWalkthroughStep step = this.resolveSingleStep(IV_NO_DIAGRAM, List.of());
        assertThat(step.representationId()).isEqualTo(this.diagramIdsByAge(viewId).get(0));
        assertThat(step.notFound()).isEmpty();
    }

    @DisplayName("GIVEN a view usage with no type, WHEN ensureDiagrams is called, THEN a General View diagram is created")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testEnsureDiagramsOnUntypedViewCreatesGeneralView() {
        this.insertModel();
        String viewId = this.idOf(UNTYPED_VIEW);

        boolean created = this.inEditingContext(editingContext -> this.walkthroughResolutionService.ensureDiagrams(editingContext, this.document(UNTYPED_VIEW, List.of())));

        assertThat(created).isTrue();
        assertThat(this.descriptionIdsOfDiagramsOn(viewId)).containsExactly(SysONRepresentationDescriptionIdentifiers.GENERAL_VIEW_DIAGRAM_DESCRIPTION_ID);
    }

    @DisplayName("GIVEN a view typed by a non-standard view definition, WHEN ensureDiagrams and resolve are called, THEN no diagram is created and the view is not found")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testNonStandardViewIsNotFound() {
        this.insertModel();
        String viewId = this.idOf(CUSTOM_VIEW);
        long countBefore = this.representationCount();
        WalkthroughDocument document = this.document(CUSTOM_VIEW, List.of(PART_A));

        boolean created = this.inEditingContext(editingContext -> this.walkthroughResolutionService.ensureDiagrams(editingContext, document));

        assertThat(created).isFalse();
        assertThat(this.representationCount()).isEqualTo(countBefore);
        assertThat(this.descriptionIdsOfDiagramsOn(viewId)).isEmpty();

        ResolvedWalkthroughStep step = this.resolveSingleStep(CUSTOM_VIEW, List.of(PART_A));
        assertThat(step.representationId()).isNull();
        assertThat(step.selectedElementIds()).containsExactly(this.idOf(PART_A));
        assertThat(step.notFound()).containsExactly(CUSTOM_VIEW);
    }

    @DisplayName("GIVEN a view whose diagram was created, WHEN the view usage is deleted, THEN resolve still returns every step and the view is not found")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testResolveAfterViewUsageDeleted() {
        this.insertModel();
        WalkthroughDocument document = new WalkthroughDocument("Walk", List.of(
                new WalkthroughStepDocument("first", "first text", IV_NO_DIAGRAM, List.of(PART_A)),
                new WalkthroughStepDocument("second", "second text", null, List.of(PART_B))));
        boolean created = this.inEditingContext(editingContext -> this.walkthroughResolutionService.ensureDiagrams(editingContext, document));
        assertThat(created).isTrue();

        this.inEditingContext(editingContext -> {
            Element viewUsage = this.qualifiedNameResolver.resolve(editingContext, IV_NO_DIAGRAM).orElseThrow();
            EcoreUtil.remove(viewUsage.getOwningMembership());
            return Boolean.TRUE;
        });

        ResolvedWalkthrough resolved = this.inEditingContext(editingContext -> this.walkthroughResolutionService.resolve(editingContext, document));

        assertThat(resolved.title()).isEqualTo("Walk");
        assertThat(resolved.steps()).hasSize(2);
        ResolvedWalkthroughStep first = resolved.steps().get(0);
        assertThat(first.title()).isEqualTo("first");
        assertThat(first.representationId()).isNull();
        assertThat(first.selectedElementIds()).containsExactly(this.idOf(PART_A));
        assertThat(first.notFound()).containsExactly(IV_NO_DIAGRAM);
        ResolvedWalkthroughStep second = resolved.steps().get(1);
        assertThat(second.title()).isEqualTo("second");
        assertThat(second.selectedElementIds()).containsExactly(this.idOf(PART_B));
        assertThat(second.notFound()).isEmpty();
    }

    @DisplayName("GIVEN a view with no diagram, WHEN resolve is called, THEN no diagram is created")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testResolveNeverCreatesDiagram() {
        this.insertModel();
        String viewId = this.idOf(IV_NO_DIAGRAM);
        long countBefore = this.representationCount();

        ResolvedWalkthroughStep step = this.resolveSingleStep(IV_NO_DIAGRAM, List.of(PART_A));

        assertThat(this.representationCount()).isEqualTo(countBefore);
        assertThat(this.descriptionIdsOfDiagramsOn(viewId)).isEmpty();
        assertThat(step.representationId()).isNull();
        assertThat(step.selectedElementIds()).containsExactly(this.idOf(PART_A));
    }

    @DisplayName("GIVEN a walkthrough with missing names, WHEN notFound is called, THEN every missing name is returned once, in file order")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testNotFoundInFileOrderWithoutDuplicates() {
        this.insertModel();
        WalkthroughDocument document = new WalkthroughDocument("Walk", List.of(
                new WalkthroughStepDocument("first", "", "Root::Walk::noView", List.of(PART_A, MISSING)),
                new WalkthroughStepDocument("second", "", CUSTOM_VIEW, List.of("Root::Walk::other", MISSING)),
                new WalkthroughStepDocument("third", "", IV_NO_DIAGRAM, List.of(PART_B))));
        long countBefore = this.representationCount();

        List<String> notFound = this.inEditingContext(editingContext -> this.walkthroughResolutionService.notFound(editingContext, document));

        assertThat(notFound).containsExactly("Root::Walk::noView", MISSING, CUSTOM_VIEW, "Root::Walk::other");
        assertThat(this.representationCount()).isEqualTo(countBefore);
    }

    private void insertModel() {
        var input = new InsertTextualSysMLv2Input(UUID.randomUUID(), EDITING_CONTEXT_ID, NewObjectAsTextProjectData.SemanticIds.ROOT_ID, MODEL);
        var result = this.insertTextualSysMLv2Runner.run(input);
        Map<String, Object> parsed = JsonPath.read(result.data(), "$.data.insertTextualSysMLv2");
        assertThat(parsed.get("__typename")).isEqualTo(SuccessPayload.class.getSimpleName());
        assertThat((List<?>) parsed.get("messages")).isEmpty();
    }

    private WalkthroughDocument document(String view, List<String> select) {
        return new WalkthroughDocument("Walk", List.of(new WalkthroughStepDocument("step", "text", view, select)));
    }

    private ResolvedWalkthroughStep resolveSingleStep(String view, List<String> select) {
        WalkthroughDocument document = this.document(view, select);
        ResolvedWalkthrough resolved = this.inEditingContext(editingContext -> this.walkthroughResolutionService.resolve(editingContext, document));
        assertThat(resolved.title()).isEqualTo("Walk");
        assertThat(resolved.steps()).hasSize(1);
        return resolved.steps().get(0);
    }

    /**
     * Creates a diagram on the view with SysON's own service, as a user would from the Explorer, and returns its id.
     */
    private String createDiagramInFixture(String viewName) {
        String viewId = this.idOf(viewName);
        int countBefore = this.diagramIdsByAge(viewId).size();
        this.inEditingContext(editingContext -> {
            Element viewUsage = this.qualifiedNameResolver.resolve(editingContext, viewName).orElseThrow();
            this.diagramMutationDiagramService.createDiagram(viewUsage, editingContext, SysONRepresentationDescriptionIdentifiers.INTERCONNECTION_VIEW_DIAGRAM_DESCRIPTION_ID);
            return Boolean.TRUE;
        });
        List<String> diagramIds = this.diagramIdsByAge(viewId);
        assertThat(diagramIds).hasSize(countBefore + 1);
        return diagramIds.get(diagramIds.size() - 1);
    }

    private String idOf(String qualifiedName) {
        return this.inEditingContext(editingContext -> this.identityService.getId(this.qualifiedNameResolver.resolve(editingContext, qualifiedName).orElseThrow()));
    }

    private long representationCount() {
        return this.jdbcClient.sql("SELECT count(*) FROM representation_metadata WHERE semantic_data_id = ?")
                .param(UUID.fromString(EDITING_CONTEXT_ID))
                .query(Long.class)
                .single();
    }

    private List<String> diagramIdsByAge(String targetObjectId) {
        return this.jdbcClient.sql("SELECT representation_metadata_id FROM representation_metadata WHERE semantic_data_id = ? AND target_object_id = ? ORDER BY created_on")
                .param(UUID.fromString(EDITING_CONTEXT_ID))
                .param(targetObjectId)
                .query(UUID.class)
                .list()
                .stream()
                .map(UUID::toString)
                .toList();
    }

    private List<String> descriptionIdsOfDiagramsOn(String targetObjectId) {
        return this.jdbcClient.sql("SELECT description_id FROM representation_metadata WHERE semantic_data_id = ? AND target_object_id = ?")
                .param(UUID.fromString(EDITING_CONTEXT_ID))
                .param(targetObjectId)
                .query(String.class)
                .list();
    }

    private <T> T inEditingContext(Function<IEMFEditingContext, T> function) {
        AtomicReference<T> result = new AtomicReference<>();
        BiFunction<IEditingContext, IInput, IPayload> editingContextFunction = (editingContext, input) -> {
            result.set(function.apply((IEMFEditingContext) editingContext));
            return new ExecuteEditingContextFunctionSuccessPayload(input.id(), result.get());
        };
        IPayload payload = this.executeEditingContextFunctionRunner
                .execute(new ExecuteEditingContextFunctionInput(UUID.randomUUID(), EDITING_CONTEXT_ID, editingContextFunction))
                .block(Duration.ofSeconds(30));
        assertThat(payload).isInstanceOf(ExecuteEditingContextFunctionSuccessPayload.class);
        return result.get();
    }
}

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
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.eclipse.sirius.components.collaborative.api.ChangeDescription;
import org.eclipse.sirius.components.collaborative.api.ChangeKind;
import org.eclipse.sirius.components.collaborative.api.IEditingContextEventHandler;
import org.eclipse.sirius.components.collaborative.messages.ICollaborativeMessageService;
import org.eclipse.sirius.components.core.api.ErrorPayload;
import org.eclipse.sirius.components.core.api.IInput;
import org.eclipse.sirius.components.core.api.IPayload;
import org.eclipse.sirius.components.emf.services.api.IEMFEditingContext;
import org.eclipse.sirius.components.representations.Message;
import org.eclipse.sirius.components.representations.MessageLevel;
import org.eclipse.syson.application.walkthrough.dto.DeleteWalkthroughInput;
import org.eclipse.syson.application.walkthrough.dto.GetWalkthroughInput;
import org.eclipse.syson.application.walkthrough.dto.GetWalkthroughPayload;
import org.eclipse.syson.application.walkthrough.dto.UploadWalkthroughInput;
import org.eclipse.syson.application.walkthrough.dto.UploadWalkthroughSuccessPayload;
import org.eclipse.syson.application.walkthrough.handlers.DeleteWalkthroughEventHandler;
import org.eclipse.syson.application.walkthrough.handlers.GetWalkthroughEventHandler;
import org.eclipse.syson.application.walkthrough.handlers.UploadWalkthroughEventHandler;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import reactor.core.publisher.Sinks;

/**
 * Unit tests of the failure paths of the walkthrough handlers: whatever a collaborator throws, each handler emits
 * exactly one payload (and the mutations one change description), and a failed upload never replaces the stored
 * walkthrough.
 *
 * <p>
 * The handlers are called directly with sinks, as the editing context event processor calls them, so that no Spring
 * context has to be started with replaced beans.
 * </p>
 *
 * @author micro1
 */
public class WalkthroughHandlerFailureTests {

    private static final String EDITING_CONTEXT_ID = "d4e1982e-1679-4fe9-b1df-08d4c21a4b77";

    private static final String CONTENT = """
            { "version": 1, "title": "Walk", "steps": [ { "title": "Step", "text": "Text", "view": "Root::Walk::iv", "select": ["Root::Walk::partA"] } ] }
            """;

    private static final String SECRET = "secret detail";

    private IEMFEditingContext editingContext;

    private WalkthroughRepository walkthroughRepository;

    private WalkthroughResolutionService walkthroughResolutionService;

    private UploadWalkthroughEventHandler uploadHandler;

    private GetWalkthroughEventHandler getHandler;

    private DeleteWalkthroughEventHandler deleteHandler;

    @BeforeEach
    public void beforeEach() {
        this.editingContext = mock(IEMFEditingContext.class);
        when(this.editingContext.getId()).thenReturn(EDITING_CONTEXT_ID);
        this.walkthroughRepository = mock(WalkthroughRepository.class);
        this.walkthroughResolutionService = mock(WalkthroughResolutionService.class);
        ICollaborativeMessageService messageService = mock(ICollaborativeMessageService.class);
        when(messageService.invalidInput(anyString(), anyString())).thenReturn("invalid input");
        WalkthroughParser walkthroughParser = new WalkthroughParser();
        this.uploadHandler = new UploadWalkthroughEventHandler(walkthroughParser, this.walkthroughRepository, this.walkthroughResolutionService, messageService, new SimpleMeterRegistry());
        this.getHandler = new GetWalkthroughEventHandler(walkthroughParser, this.walkthroughRepository, this.walkthroughResolutionService, new SimpleMeterRegistry());
        this.deleteHandler = new DeleteWalkthroughEventHandler(this.walkthroughRepository, messageService, new SimpleMeterRegistry());
    }

    @DisplayName("GIVEN ensureDiagrams throws, WHEN a walkthrough is uploaded, THEN an error is answered, nothing is stored and explorers are refreshed")
    @Test
    public void testUploadWhenEnsureDiagramsThrows() {
        when(this.walkthroughResolutionService.ensureDiagrams(any(), any())).thenThrow(new IllegalStateException(SECRET));

        Result result = this.run(this.uploadHandler, this.uploadInput());

        this.assertUploadError(result.payload());
        verify(this.walkthroughRepository, never()).save(any(), any());
        assertThat(result.changeDescriptions()).extracting(ChangeDescription::getKind).containsExactly(ChangeKind.REPRESENTATION_CREATION);
    }

    @DisplayName("GIVEN a diagram was created and notFound then throws, WHEN a walkthrough is uploaded, THEN an error is answered, nothing is stored and explorers are refreshed")
    @Test
    public void testUploadWhenNotFoundThrowsAfterDiagramCreated() {
        when(this.walkthroughResolutionService.ensureDiagrams(any(), any())).thenReturn(true);
        when(this.walkthroughResolutionService.notFound(any(), any())).thenThrow(new IllegalStateException(SECRET));

        Result result = this.run(this.uploadHandler, this.uploadInput());

        this.assertUploadError(result.payload());
        verify(this.walkthroughRepository, never()).save(any(), any());
        assertThat(result.changeDescriptions()).extracting(ChangeDescription::getKind).containsExactly(ChangeKind.REPRESENTATION_CREATION);
    }

    @DisplayName("GIVEN the repository throws on save and no diagram was created, WHEN a walkthrough is uploaded, THEN an error is answered with no change")
    @Test
    public void testUploadWhenSaveThrows() {
        when(this.walkthroughResolutionService.ensureDiagrams(any(), any())).thenReturn(false);
        when(this.walkthroughResolutionService.notFound(any(), any())).thenReturn(List.of());
        doThrow(new IllegalStateException(SECRET)).when(this.walkthroughRepository).save(any(), any());

        Result result = this.run(this.uploadHandler, this.uploadInput());

        this.assertUploadError(result.payload());
        assertThat(result.changeDescriptions()).extracting(ChangeDescription::getKind).containsExactly(ChangeKind.NOTHING);
    }

    @DisplayName("GIVEN valid content, WHEN a walkthrough is uploaded, THEN diagrams and names are handled before the walkthrough is stored")
    @Test
    public void testUploadSavesLast() {
        when(this.walkthroughResolutionService.ensureDiagrams(any(), any())).thenReturn(false);
        when(this.walkthroughResolutionService.notFound(any(), any())).thenReturn(List.of("Root::Walk::partA"));

        Result result = this.run(this.uploadHandler, this.uploadInput());

        assertThat(result.payload()).isInstanceOf(UploadWalkthroughSuccessPayload.class);
        assertThat(((UploadWalkthroughSuccessPayload) result.payload()).notFound()).containsExactly("Root::Walk::partA");
        assertThat(result.changeDescriptions()).extracting(ChangeDescription::getKind).containsExactly(ChangeKind.NOTHING);
        InOrder order = inOrder(this.walkthroughResolutionService, this.walkthroughRepository);
        order.verify(this.walkthroughResolutionService).ensureDiagrams(any(), any());
        order.verify(this.walkthroughResolutionService).notFound(any(), any());
        order.verify(this.walkthroughRepository).save(UUID.fromString(EDITING_CONTEXT_ID), CONTENT);
    }

    @DisplayName("GIVEN the repository throws, WHEN the walkthrough is read, THEN an error is answered")
    @Test
    public void testReadWhenRepositoryThrows() {
        when(this.walkthroughRepository.findContent(any())).thenThrow(new IllegalStateException(SECRET));

        Result result = this.run(this.getHandler, new GetWalkthroughInput(UUID.randomUUID(), EDITING_CONTEXT_ID));

        this.assertReadError(result.payload());
        assertThat(result.changeDescriptions()).isEmpty();
    }

    @DisplayName("GIVEN resolution throws, WHEN the walkthrough is read, THEN an error is answered")
    @Test
    public void testReadWhenResolutionThrows() {
        when(this.walkthroughRepository.findContent(any())).thenReturn(Optional.of(CONTENT));
        when(this.walkthroughResolutionService.resolve(any(), any())).thenThrow(new IllegalStateException(SECRET));

        Result result = this.run(this.getHandler, new GetWalkthroughInput(UUID.randomUUID(), EDITING_CONTEXT_ID));

        this.assertReadError(result.payload());
        assertThat(result.changeDescriptions()).isEmpty();
    }

    @DisplayName("GIVEN stored text that no longer parses, WHEN the walkthrough is read, THEN an error is answered and nothing is resolved")
    @Test
    public void testReadWhenStoredTextDoesNotParse() {
        when(this.walkthroughRepository.findContent(any())).thenReturn(Optional.of("not json"));

        Result result = this.run(this.getHandler, new GetWalkthroughInput(UUID.randomUUID(), EDITING_CONTEXT_ID));

        this.assertReadError(result.payload());
        verify(this.walkthroughResolutionService, never()).resolve(any(), any());
        assertThat(result.changeDescriptions()).isEmpty();
    }

    @DisplayName("GIVEN nothing stored, WHEN the walkthrough is read, THEN a payload with no walkthrough is answered")
    @Test
    public void testReadWhenNothingStored() {
        when(this.walkthroughRepository.findContent(any())).thenReturn(Optional.empty());

        Result result = this.run(this.getHandler, new GetWalkthroughInput(UUID.randomUUID(), EDITING_CONTEXT_ID));

        assertThat(result.payload()).isInstanceOf(GetWalkthroughPayload.class);
        assertThat(((GetWalkthroughPayload) result.payload()).walkthrough()).isNull();
        assertThat(result.changeDescriptions()).isEmpty();
    }

    @DisplayName("GIVEN the repository throws, WHEN the walkthrough is deleted, THEN an error is answered with no change")
    @Test
    public void testDeleteWhenRepositoryThrows() {
        doThrow(new IllegalStateException(SECRET)).when(this.walkthroughRepository).delete(any());

        Result result = this.run(this.deleteHandler, new DeleteWalkthroughInput(UUID.randomUUID(), EDITING_CONTEXT_ID));

        assertThat(result.payload()).isInstanceOf(ErrorPayload.class);
        assertThat(((ErrorPayload) result.payload()).messages()).extracting(Message::body, Message::level)
                .containsExactly(tuple("The walkthrough could not be removed.", MessageLevel.ERROR));
        assertThat(result.changeDescriptions()).extracting(ChangeDescription::getKind).containsExactly(ChangeKind.NOTHING);
    }

    private UploadWalkthroughInput uploadInput() {
        return new UploadWalkthroughInput(UUID.randomUUID(), EDITING_CONTEXT_ID, CONTENT);
    }

    private void assertUploadError(IPayload payload) {
        assertThat(payload).isInstanceOf(ErrorPayload.class);
        assertThat(((ErrorPayload) payload).messages()).extracting(Message::body, Message::level)
                .containsExactly(tuple("The walkthrough could not be uploaded.", MessageLevel.ERROR));
    }

    private void assertReadError(IPayload payload) {
        assertThat(payload).isInstanceOf(ErrorPayload.class);
        assertThat(((ErrorPayload) payload).messages()).extracting(Message::body, Message::level)
                .containsExactly(tuple("The walkthrough could not be read.", MessageLevel.ERROR));
    }

    /**
     * Calls the handler as the editing context event processor does and collects what it emitted. The handler must not
     * throw, and the payload must already be there when it returns.
     */
    private Result run(IEditingContextEventHandler handler, IInput input) {
        Sinks.One<IPayload> payloadSink = Sinks.one();
        Sinks.Many<ChangeDescription> changeDescriptionSink = Sinks.many().unicast().onBackpressureBuffer();

        assertThatCode(() -> handler.handle(payloadSink, changeDescriptionSink, this.editingContext, input)).doesNotThrowAnyException();

        changeDescriptionSink.tryEmitComplete();
        IPayload payload = payloadSink.asMono().block(Duration.ofSeconds(1));
        assertThat(payload).isNotNull();
        List<ChangeDescription> changeDescriptions = changeDescriptionSink.asFlux().collectList().block(Duration.ofSeconds(1));
        return new Result(payload, changeDescriptions);
    }

    /**
     * What a handler emitted.
     *
     * @param payload
     *         The payload
     * @param changeDescriptions
     *         The change descriptions
     * @author micro1
     */
    private record Result(IPayload payload, List<ChangeDescription> changeDescriptions) {
    }
}

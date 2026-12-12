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
package org.eclipse.syson.application.walkthrough.handlers;

import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

import org.eclipse.sirius.components.collaborative.api.ChangeDescription;
import org.eclipse.sirius.components.collaborative.api.ChangeKind;
import org.eclipse.sirius.components.collaborative.api.IEditingContextEventHandler;
import org.eclipse.sirius.components.collaborative.api.Monitoring;
import org.eclipse.sirius.components.collaborative.messages.ICollaborativeMessageService;
import org.eclipse.sirius.components.core.api.ErrorPayload;
import org.eclipse.sirius.components.core.api.IEditingContext;
import org.eclipse.sirius.components.core.api.IInput;
import org.eclipse.sirius.components.core.api.IPayload;
import org.eclipse.sirius.components.emf.services.api.IEMFEditingContext;
import org.eclipse.sirius.components.representations.Message;
import org.eclipse.sirius.components.representations.MessageLevel;
import org.eclipse.sirius.web.application.UUIDParser;
import org.eclipse.syson.application.walkthrough.WalkthroughParseResult;
import org.eclipse.syson.application.walkthrough.WalkthroughParser;
import org.eclipse.syson.application.walkthrough.WalkthroughRepository;
import org.eclipse.syson.application.walkthrough.WalkthroughResolutionService;
import org.eclipse.syson.application.walkthrough.dto.UploadWalkthroughInput;
import org.eclipse.syson.application.walkthrough.dto.UploadWalkthroughSuccessPayload;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import reactor.core.publisher.Sinks.Many;
import reactor.core.publisher.Sinks.One;

/**
 * Handles the {@code uploadWalkthrough} mutation: validates the walkthrough file, stores it and creates the missing
 * diagrams of its views.
 *
 * <p>
 * Invalid content is refused and nothing is stored, so the previous walkthrough of the project stays in place. The
 * model is never changed: the change kind is {@link ChangeKind#REPRESENTATION_CREATION} when a diagram was created, so
 * that open explorers show it, and {@link ChangeKind#NOTHING} otherwise.
 * </p>
 * <p>
 * The walkthrough is stored only after its diagrams and names have been handled. Any failure is logged and answered
 * with a generic error, so the request always completes and a failed upload never replaces the stored walkthrough.
 * </p>
 *
 * @author micro1
 */
@Service
public class UploadWalkthroughEventHandler implements IEditingContextEventHandler {

    private static final Logger LOGGER = LoggerFactory.getLogger(UploadWalkthroughEventHandler.class);

    private final WalkthroughParser walkthroughParser;

    private final WalkthroughRepository walkthroughRepository;

    private final WalkthroughResolutionService walkthroughResolutionService;

    private final ICollaborativeMessageService messageService;

    private final Counter counter;

    public UploadWalkthroughEventHandler(WalkthroughParser walkthroughParser, WalkthroughRepository walkthroughRepository, WalkthroughResolutionService walkthroughResolutionService,
            ICollaborativeMessageService messageService, MeterRegistry meterRegistry) {
        this.walkthroughParser = Objects.requireNonNull(walkthroughParser);
        this.walkthroughRepository = Objects.requireNonNull(walkthroughRepository);
        this.walkthroughResolutionService = Objects.requireNonNull(walkthroughResolutionService);
        this.messageService = Objects.requireNonNull(messageService);
        this.counter = Counter.builder(Monitoring.EVENT_HANDLER)
                .tag(Monitoring.NAME, this.getClass().getSimpleName())
                .register(meterRegistry);
    }

    @Override
    public boolean canHandle(IEditingContext editingContext, IInput input) {
        return input instanceof UploadWalkthroughInput;
    }

    @Override
    @SuppressWarnings("checkstyle:IllegalCatch")
    public void handle(One<IPayload> payloadSink, Many<ChangeDescription> changeDescriptionSink, IEditingContext editingContext, IInput input) {
        this.counter.increment();

        List<Message> messages = List.of(new Message(this.messageService.invalidInput(input.getClass().getSimpleName(), UploadWalkthroughInput.class.getSimpleName()),
                MessageLevel.ERROR));
        String changeKind = ChangeKind.NOTHING;
        IPayload payload = null;

        if (input instanceof UploadWalkthroughInput uploadInput && editingContext instanceof IEMFEditingContext emfEditingContext) {
            try {
                Optional<UUID> editingContextId = new UUIDParser().parse(editingContext.getId());
                if (editingContextId.isEmpty()) {
                    messages = List.of(new Message("The editing context id " + editingContext.getId() + " is not a valid project id.", MessageLevel.ERROR));
                } else {
                    WalkthroughParseResult parseResult = this.walkthroughParser.parse(uploadInput.content());
                    if (parseResult.document() == null || !parseResult.errors().isEmpty()) {
                        messages = parseResult.errors().stream()
                                .map(error -> new Message(error, MessageLevel.ERROR))
                                .toList();
                    } else {
                        // If ensureDiagrams fails part way, some diagrams may exist already: refresh the explorers anyway.
                        changeKind = ChangeKind.REPRESENTATION_CREATION;
                        boolean diagramCreated = this.walkthroughResolutionService.ensureDiagrams(emfEditingContext, parseResult.document());
                        if (!diagramCreated) {
                            changeKind = ChangeKind.NOTHING;
                        }
                        List<String> notFound = this.walkthroughResolutionService.notFound(emfEditingContext, parseResult.document());
                        // Saved last, so that a failure above leaves the previous walkthrough in place.
                        this.walkthroughRepository.save(editingContextId.get(), uploadInput.content());
                        payload = new UploadWalkthroughSuccessPayload(input.id(), notFound, List.copyOf(parseResult.warnings()));
                    }
                }
            } catch (RuntimeException exception) {
                LOGGER.error("The walkthrough of the editing context {} could not be uploaded", editingContext.getId(), exception);
                messages = List.of(new Message("The walkthrough could not be uploaded.", MessageLevel.ERROR));
            }
        }

        if (payload == null) {
            payload = new ErrorPayload(input.id(), messages);
        }

        payloadSink.tryEmitValue(payload);
        changeDescriptionSink.tryEmitNext(new ChangeDescription(changeKind, editingContext.getId(), input));
    }
}

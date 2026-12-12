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
import org.eclipse.sirius.components.core.api.SuccessPayload;
import org.eclipse.sirius.components.representations.Message;
import org.eclipse.sirius.components.representations.MessageLevel;
import org.eclipse.sirius.web.application.UUIDParser;
import org.eclipse.syson.application.walkthrough.WalkthroughRepository;
import org.eclipse.syson.application.walkthrough.dto.DeleteWalkthroughInput;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import reactor.core.publisher.Sinks.Many;
import reactor.core.publisher.Sinks.One;

/**
 * Handles the {@code deleteWalkthrough} mutation: removes the walkthrough of the project, if any. Deleting a project
 * with no walkthrough succeeds. The diagrams created for the walkthrough are kept, and the model is never changed. A
 * failure of the repository is logged and answered with a generic error, so the request always completes.
 *
 * @author micro1
 */
@Service
public class DeleteWalkthroughEventHandler implements IEditingContextEventHandler {

    private static final Logger LOGGER = LoggerFactory.getLogger(DeleteWalkthroughEventHandler.class);

    private final WalkthroughRepository walkthroughRepository;

    private final ICollaborativeMessageService messageService;

    private final Counter counter;

    public DeleteWalkthroughEventHandler(WalkthroughRepository walkthroughRepository, ICollaborativeMessageService messageService, MeterRegistry meterRegistry) {
        this.walkthroughRepository = Objects.requireNonNull(walkthroughRepository);
        this.messageService = Objects.requireNonNull(messageService);
        this.counter = Counter.builder(Monitoring.EVENT_HANDLER)
                .tag(Monitoring.NAME, this.getClass().getSimpleName())
                .register(meterRegistry);
    }

    @Override
    public boolean canHandle(IEditingContext editingContext, IInput input) {
        return input instanceof DeleteWalkthroughInput;
    }

    @Override
    @SuppressWarnings("checkstyle:IllegalCatch")
    public void handle(One<IPayload> payloadSink, Many<ChangeDescription> changeDescriptionSink, IEditingContext editingContext, IInput input) {
        this.counter.increment();

        List<Message> messages = List.of(new Message(this.messageService.invalidInput(input.getClass().getSimpleName(), DeleteWalkthroughInput.class.getSimpleName()),
                MessageLevel.ERROR));
        ChangeDescription changeDescription = new ChangeDescription(ChangeKind.NOTHING, editingContext.getId(), input);

        IPayload payload = null;

        if (input instanceof DeleteWalkthroughInput) {
            Optional<UUID> editingContextId = new UUIDParser().parse(editingContext.getId());
            if (editingContextId.isPresent()) {
                try {
                    this.walkthroughRepository.delete(editingContextId.get());
                    payload = new SuccessPayload(input.id());
                } catch (RuntimeException exception) {
                    LOGGER.error("The walkthrough of the editing context {} could not be removed", editingContext.getId(), exception);
                    messages = List.of(new Message("The walkthrough could not be removed.", MessageLevel.ERROR));
                }
            } else {
                messages = List.of(new Message("The editing context id " + editingContext.getId() + " is not a valid project id.", MessageLevel.ERROR));
            }
        }

        if (payload == null) {
            payload = new ErrorPayload(input.id(), messages);
        }

        payloadSink.tryEmitValue(payload);
        changeDescriptionSink.tryEmitNext(changeDescription);
    }
}

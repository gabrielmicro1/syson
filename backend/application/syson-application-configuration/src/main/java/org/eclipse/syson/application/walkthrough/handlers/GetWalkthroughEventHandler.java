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

import org.eclipse.sirius.components.collaborative.api.ChangeDescription;
import org.eclipse.sirius.components.collaborative.api.IEditingContextEventHandler;
import org.eclipse.sirius.components.collaborative.api.Monitoring;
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
import org.eclipse.syson.application.walkthrough.dto.GetWalkthroughInput;
import org.eclipse.syson.application.walkthrough.dto.GetWalkthroughPayload;
import org.eclipse.syson.application.walkthrough.dto.ResolvedWalkthrough;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import reactor.core.publisher.Sinks.Many;
import reactor.core.publisher.Sinks.One;

/**
 * Reads the walkthrough of a project and resolves its names against the current model. Never writes.
 *
 * <p>
 * The walkthrough is null when the project has none. When the stored text no longer parses (logged as a warning with
 * the number of parser errors), or when reading or resolving fails (logged with the exception), an error payload is
 * answered instead, so that the query reports an error rather than "no walkthrough". Exactly one payload is always
 * emitted, so the query always completes.
 * </p>
 *
 * @author micro1
 */
@Service
public class GetWalkthroughEventHandler implements IEditingContextEventHandler {

    private static final Logger LOGGER = LoggerFactory.getLogger(GetWalkthroughEventHandler.class);

    private final WalkthroughParser walkthroughParser;

    private final WalkthroughRepository walkthroughRepository;

    private final WalkthroughResolutionService walkthroughResolutionService;

    private final Counter counter;

    public GetWalkthroughEventHandler(WalkthroughParser walkthroughParser, WalkthroughRepository walkthroughRepository, WalkthroughResolutionService walkthroughResolutionService,
            MeterRegistry meterRegistry) {
        this.walkthroughParser = Objects.requireNonNull(walkthroughParser);
        this.walkthroughRepository = Objects.requireNonNull(walkthroughRepository);
        this.walkthroughResolutionService = Objects.requireNonNull(walkthroughResolutionService);
        this.counter = Counter.builder(Monitoring.EVENT_HANDLER)
                .tag(Monitoring.NAME, this.getClass().getSimpleName())
                .register(meterRegistry);
    }

    @Override
    public boolean canHandle(IEditingContext editingContext, IInput input) {
        return input instanceof GetWalkthroughInput;
    }

    @Override
    @SuppressWarnings("checkstyle:IllegalCatch")
    public void handle(One<IPayload> payloadSink, Many<ChangeDescription> changeDescriptionSink, IEditingContext editingContext, IInput input) {
        this.counter.increment();

        IPayload payload = new GetWalkthroughPayload(input.id(), null);
        if (input instanceof GetWalkthroughInput && editingContext instanceof IEMFEditingContext emfEditingContext) {
            try {
                Optional<String> content = new UUIDParser().parse(editingContext.getId())
                        .flatMap(this.walkthroughRepository::findContent);
                if (content.isPresent()) {
                    payload = this.resolve(emfEditingContext, input, content.get());
                }
            } catch (RuntimeException exception) {
                LOGGER.error("The walkthrough of the editing context {} could not be read", editingContext.getId(), exception);
                payload = this.readError(input);
            }
        }

        // A query: no change description is emitted, as in the expressions query handler.
        payloadSink.tryEmitValue(payload);
    }

    private IPayload resolve(IEMFEditingContext editingContext, IInput input, String content) {
        IPayload payload;
        WalkthroughParseResult parseResult = this.walkthroughParser.parse(content);
        if (parseResult.document() != null && parseResult.errors().isEmpty()) {
            ResolvedWalkthrough walkthrough = this.walkthroughResolutionService.resolve(editingContext, parseResult.document());
            payload = new GetWalkthroughPayload(input.id(), walkthrough);
        } else {
            LOGGER.warn("The stored walkthrough of the editing context {} no longer parses ({} errors)", editingContext.getId(), parseResult.errors().size());
            payload = this.readError(input);
        }
        return payload;
    }

    private IPayload readError(IInput input) {
        return new ErrorPayload(input.id(), List.of(new Message("The walkthrough could not be read.", MessageLevel.ERROR)));
    }
}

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

import java.util.Objects;
import java.util.Optional;

import org.eclipse.sirius.components.collaborative.api.ChangeDescription;
import org.eclipse.sirius.components.collaborative.api.IEditingContextEventHandler;
import org.eclipse.sirius.components.collaborative.api.Monitoring;
import org.eclipse.sirius.components.core.api.IEditingContext;
import org.eclipse.sirius.components.core.api.IInput;
import org.eclipse.sirius.components.core.api.IPayload;
import org.eclipse.sirius.components.emf.services.api.IEMFEditingContext;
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
 * The walkthrough is null when the project has none, and also when the stored text no longer parses, which is logged
 * as a warning. Any failure while reading or resolving is logged and also answered with no walkthrough, so the query
 * always completes.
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

        ResolvedWalkthrough walkthrough = null;
        if (input instanceof GetWalkthroughInput && editingContext instanceof IEMFEditingContext emfEditingContext) {
            try {
                Optional<String> content = new UUIDParser().parse(editingContext.getId())
                        .flatMap(this.walkthroughRepository::findContent);
                if (content.isPresent()) {
                    walkthrough = this.resolve(emfEditingContext, content.get());
                }
            } catch (RuntimeException exception) {
                LOGGER.error("The walkthrough of the editing context {} could not be read", editingContext.getId(), exception);
            }
        }

        // A query: no change description is emitted, as in the expressions query handler.
        payloadSink.tryEmitValue(new GetWalkthroughPayload(input.id(), walkthrough));
    }

    private ResolvedWalkthrough resolve(IEMFEditingContext editingContext, String content) {
        ResolvedWalkthrough walkthrough = null;
        WalkthroughParseResult parseResult = this.walkthroughParser.parse(content);
        if (parseResult.document() != null && parseResult.errors().isEmpty()) {
            walkthrough = this.walkthroughResolutionService.resolve(editingContext, parseResult.document());
        } else {
            LOGGER.warn("The stored walkthrough of the editing context {} no longer parses ({} errors)", editingContext.getId(), parseResult.errors().size());
        }
        return walkthrough;
    }
}

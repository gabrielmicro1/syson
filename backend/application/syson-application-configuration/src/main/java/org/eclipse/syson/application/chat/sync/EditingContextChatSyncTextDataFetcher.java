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
package org.eclipse.syson.application.chat.sync;

import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import org.eclipse.sirius.components.annotations.spring.graphql.QueryDataFetcher;
import org.eclipse.sirius.components.graphql.api.IDataFetcherWithFieldCoordinates;
import org.eclipse.sirius.components.graphql.api.IEditingContextDispatcher;

import graphql.schema.DataFetchingEnvironment;
import reactor.core.publisher.Mono;

/**
 * The data fetcher of the {@code chatSyncText} field of {@code EditingContext}: null when the element is not found.
 *
 * @author micro1
 */
@QueryDataFetcher(type = "EditingContext", field = "chatSyncText")
public class EditingContextChatSyncTextDataFetcher implements IDataFetcherWithFieldCoordinates<CompletableFuture<String>> {

    private final IEditingContextDispatcher editingContextDispatcher;

    public EditingContextChatSyncTextDataFetcher(IEditingContextDispatcher editingContextDispatcher) {
        this.editingContextDispatcher = Objects.requireNonNull(editingContextDispatcher);
    }

    @Override
    public CompletableFuture<String> get(DataFetchingEnvironment environment) throws Exception {
        String editingContextId = environment.getSource();
        String elementId = environment.getArgument("elementId");
        ChatSyncTextInput input = new ChatSyncTextInput(UUID.randomUUID(), editingContextId, elementId);
        return this.editingContextDispatcher.dispatchQuery(editingContextId, input)
                .flatMap(payload -> payload instanceof ChatSyncTextPayload text ? Mono.justOrEmpty(text.text()) : Mono.<String> error(new IllegalStateException("The text could not be read.")))
                .toFuture();
    }
}

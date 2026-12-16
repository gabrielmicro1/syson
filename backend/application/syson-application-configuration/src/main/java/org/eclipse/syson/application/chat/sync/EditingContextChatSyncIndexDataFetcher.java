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

import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import org.eclipse.sirius.components.annotations.spring.graphql.QueryDataFetcher;
import org.eclipse.sirius.components.graphql.api.IDataFetcherWithFieldCoordinates;
import org.eclipse.sirius.components.graphql.api.IEditingContextDispatcher;

import graphql.schema.DataFetchingEnvironment;
import reactor.core.publisher.Mono;

/**
 * The data fetcher of the {@code chatSyncIndex} field of {@code EditingContext}.
 *
 * @author micro1
 */
@QueryDataFetcher(type = "EditingContext", field = "chatSyncIndex")
public class EditingContextChatSyncIndexDataFetcher implements IDataFetcherWithFieldCoordinates<CompletableFuture<List<ChatSyncEntry>>> {

    private final IEditingContextDispatcher editingContextDispatcher;

    public EditingContextChatSyncIndexDataFetcher(IEditingContextDispatcher editingContextDispatcher) {
        this.editingContextDispatcher = Objects.requireNonNull(editingContextDispatcher);
    }

    @Override
    public CompletableFuture<List<ChatSyncEntry>> get(DataFetchingEnvironment environment) throws Exception {
        String editingContextId = environment.getSource();
        ChatSyncIndexInput input = new ChatSyncIndexInput(UUID.randomUUID(), editingContextId);
        return this.editingContextDispatcher.dispatchQuery(editingContextId, input)
                .flatMap(payload -> payload instanceof ChatSyncIndexPayload index ? Mono.just(index.entries()) : Mono.<List<ChatSyncEntry>> error(new IllegalStateException("The index could not be read.")))
                .toFuture();
    }
}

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
package org.eclipse.syson.application.walkthrough.graphql;

import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

import org.eclipse.sirius.components.annotations.spring.graphql.QueryDataFetcher;
import org.eclipse.sirius.components.graphql.api.IDataFetcherWithFieldCoordinates;
import org.eclipse.sirius.components.graphql.api.IEditingContextDispatcher;
import org.eclipse.syson.application.walkthrough.dto.GetWalkthroughInput;
import org.eclipse.syson.application.walkthrough.dto.GetWalkthroughPayload;
import org.eclipse.syson.application.walkthrough.dto.ResolvedWalkthrough;

import graphql.schema.DataFetchingEnvironment;

/**
 * The data fetcher of the {@code walkthrough} field of {@code EditingContext}. Resolves to null when the project has
 * no walkthrough.
 *
 * @author micro1
 */
@QueryDataFetcher(type = "EditingContext", field = "walkthrough")
public class EditingContextWalkthroughDataFetcher implements IDataFetcherWithFieldCoordinates<CompletableFuture<ResolvedWalkthrough>> {

    private final IEditingContextDispatcher editingContextDispatcher;

    public EditingContextWalkthroughDataFetcher(IEditingContextDispatcher editingContextDispatcher) {
        this.editingContextDispatcher = Objects.requireNonNull(editingContextDispatcher);
    }

    @Override
    public CompletableFuture<ResolvedWalkthrough> get(DataFetchingEnvironment environment) throws Exception {
        String editingContextId = environment.getSource();

        GetWalkthroughInput input = new GetWalkthroughInput(UUID.randomUUID(), editingContextId);
        return this.editingContextDispatcher.dispatchQuery(input.editingContextId(), input)
                .filter(GetWalkthroughPayload.class::isInstance)
                .map(GetWalkthroughPayload.class::cast)
                .mapNotNull(GetWalkthroughPayload::walkthrough)
                .toFuture();
    }
}

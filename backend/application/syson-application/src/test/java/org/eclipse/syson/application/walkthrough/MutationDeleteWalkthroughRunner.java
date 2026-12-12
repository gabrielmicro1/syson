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

import java.util.Objects;

import org.eclipse.sirius.components.graphql.tests.api.GraphQLResult;
import org.eclipse.sirius.components.graphql.tests.api.IGraphQLRequestor;
import org.eclipse.sirius.components.graphql.tests.api.IMutationRunner;
import org.eclipse.syson.application.walkthrough.dto.DeleteWalkthroughInput;
import org.springframework.stereotype.Service;

/**
 * Runs the {@code deleteWalkthrough} mutation.
 *
 * @author micro1
 */
@Service
public class MutationDeleteWalkthroughRunner implements IMutationRunner<DeleteWalkthroughInput> {

    private static final String QUERY = """
            mutation deleteWalkthrough($input: DeleteWalkthroughInput!) {
              deleteWalkthrough(input: $input) {
                __typename
                ... on ErrorPayload {
                  messages {
                    level
                    body
                  }
                }
              }
            }
            """;

    private final IGraphQLRequestor graphQLRequestor;

    public MutationDeleteWalkthroughRunner(IGraphQLRequestor graphQLRequestor) {
        this.graphQLRequestor = Objects.requireNonNull(graphQLRequestor);
    }

    @Override
    public GraphQLResult run(DeleteWalkthroughInput input) {
        return this.graphQLRequestor.execute(QUERY, input);
    }
}

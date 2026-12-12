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
package org.eclipse.syson.application.walkthrough.dto;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

import org.eclipse.sirius.components.core.api.IPayload;

/**
 * The payload of a successful {@code uploadWalkthrough} mutation.
 *
 * @param id
 *         The id of the input
 * @param notFound
 *         The names of the walkthrough that were not found in the model, in file order, without duplicates
 * @param warnings
 *         The warnings of the parser
 * @author micro1
 */
public record UploadWalkthroughSuccessPayload(UUID id, List<String> notFound, List<String> warnings) implements IPayload {

    public UploadWalkthroughSuccessPayload {
        Objects.requireNonNull(id);
        Objects.requireNonNull(notFound);
        Objects.requireNonNull(warnings);
    }
}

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

import java.util.Objects;
import java.util.UUID;

import org.eclipse.sirius.components.core.api.IPayload;

/**
 * The payload of a read of the walkthrough of a project.
 *
 * @param id
 *         The id of the input
 * @param walkthrough
 *         The resolved walkthrough, or null when the project has none
 * @author micro1
 */
public record GetWalkthroughPayload(UUID id, ResolvedWalkthrough walkthrough) implements IPayload {

    public GetWalkthroughPayload {
        Objects.requireNonNull(id);
    }
}

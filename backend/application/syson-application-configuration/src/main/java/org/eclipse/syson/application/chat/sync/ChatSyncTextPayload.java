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

import org.eclipse.sirius.components.core.api.IPayload;

/**
 * The SysML v2 text of one element, null when the element is not found.
 *
 * @param id
 *            the id of the input
 * @param text
 *            the text
 * @author micro1
 */
public record ChatSyncTextPayload(UUID id, String text) implements IPayload {
    public ChatSyncTextPayload {
        Objects.requireNonNull(id);
    }
}

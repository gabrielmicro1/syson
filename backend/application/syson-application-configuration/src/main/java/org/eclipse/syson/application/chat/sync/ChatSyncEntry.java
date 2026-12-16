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

/**
 * One element of the project's own model, as the chat sync sees it.
 *
 * @param id
 *            the element id
 * @param kind
 *            the metaclass name, such as {@code PartUsage}
 * @param name
 *            the name, or the empty string
 * @param qualifiedName
 *            the qualified name, or the empty string
 * @param ownerId
 *            the id of the owning element, or the empty string for a root
 * @param signature
 *            a digest of the element's own attribute values and references, which changes when any of them changes
 * @author micro1
 */
public record ChatSyncEntry(String id, String kind, String name, String qualifiedName, String ownerId, String signature) {
    public ChatSyncEntry {
        Objects.requireNonNull(id);
    }
}

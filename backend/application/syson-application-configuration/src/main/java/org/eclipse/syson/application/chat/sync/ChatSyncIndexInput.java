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

import java.util.UUID;

import org.eclipse.sirius.components.core.api.IInput;

/**
 * Asks for the index of the project's own model.
 *
 * @param id
 *            the id of the input
 * @param editingContextId
 *            the editing context
 * @author micro1
 */
public record ChatSyncIndexInput(UUID id, String editingContextId) implements IInput {
}

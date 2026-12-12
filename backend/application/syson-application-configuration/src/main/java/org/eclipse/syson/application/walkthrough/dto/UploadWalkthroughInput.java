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

import java.util.UUID;

import org.eclipse.sirius.components.core.api.IInput;

/**
 * The input of the {@code uploadWalkthrough} mutation.
 *
 * @param id
 *         The id of the input
 * @param editingContextId
 *         The id of the editing context of the project
 * @param content
 *         The text of the walkthrough file
 * @author micro1
 */
public record UploadWalkthroughInput(UUID id, String editingContextId, String content) implements IInput {

}

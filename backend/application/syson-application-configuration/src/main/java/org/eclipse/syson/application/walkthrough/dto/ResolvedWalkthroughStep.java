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

/**
 * A step of a walkthrough whose names have been resolved against the model of a project.
 *
 * @param title
 *         The title of the step
 * @param text
 *         The text of the step
 * @param representationId
 *         The id of the diagram to open, null when the step has no view or it was not found
 * @param selectedElementIds
 *         The ids of the elements to select, in the order of the walkthrough file
 * @param notFound
 *         The names of the step that were not found, in the order of the walkthrough file
 * @author micro1
 */
public record ResolvedWalkthroughStep(String title, String text, String representationId, List<String> selectedElementIds, List<String> notFound) {

}

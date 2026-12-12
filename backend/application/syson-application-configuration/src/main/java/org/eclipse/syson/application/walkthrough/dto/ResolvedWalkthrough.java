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
 * A walkthrough whose names have been resolved against the model of a project.
 *
 * @param title
 *         The title of the walkthrough
 * @param steps
 *         The resolved steps, in the order of the walkthrough file
 * @author micro1
 */
public record ResolvedWalkthrough(String title, List<ResolvedWalkthroughStep> steps) {

}

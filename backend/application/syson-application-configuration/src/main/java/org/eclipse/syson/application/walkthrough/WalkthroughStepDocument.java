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

import java.util.List;

/**
 * A step of a parsed walkthrough file.
 *
 * @param title
 *         The title of the step
 * @param text
 *         The text of the step
 * @param view
 *         The qualified name of the view to open, may be null
 * @param select
 *         The qualified names of the elements to select, never null
 * @author micro1
 */
public record WalkthroughStepDocument(String title, String text, String view, List<String> select) {

}

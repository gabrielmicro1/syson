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
 * A parsed walkthrough file: a title and the ordered steps a reader follows.
 *
 * @param title
 *         The title of the walkthrough
 * @param steps
 *         The steps of the walkthrough, never empty
 * @author micro1
 */
public record WalkthroughDocument(String title, List<WalkthroughStepDocument> steps) {

}

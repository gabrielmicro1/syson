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
 * The outcome of parsing a walkthrough file.
 *
 * @param document
 *         The parsed document, null when there are errors
 * @param errors
 *         The problems that make the file unusable, each naming the field concerned
 * @param warnings
 *         The problems that do not prevent using the file
 * @author micro1
 */
public record WalkthroughParseResult(WalkthroughDocument document, List<String> errors, List<String> warnings) {

}

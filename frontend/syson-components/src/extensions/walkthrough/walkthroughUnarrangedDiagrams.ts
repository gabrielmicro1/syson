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
import { createObservableIdSet } from './observableIdSet';

/**
 * The diagrams known to have never been laid out, as reported by WalkthroughAutoArrange from inside the diagram on a
 * read-only project, so that the walkthrough panel can say that they cannot be arranged.
 */
const unarrangedDiagrams = createObservableIdSet();

export const setDiagramUnarranged = unarrangedDiagrams.setMember;

export const useDiagramUnarranged = unarrangedDiagrams.useMember;

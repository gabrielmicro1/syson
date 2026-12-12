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
 * The diagrams that are displayed with their nodes in their final place: drawn, and arranged when the walkthrough
 * arranges them. WalkthroughAutoArrange reports them from inside the diagram; useShowStep waits for this before it
 * selects a step's elements, so that the diagram can select and reveal its nodes where they will stay.
 */
const readyDiagrams = createObservableIdSet();

export const setDiagramReady = readyDiagrams.setMember;

export const useDiagramReady = readyDiagrams.useMember;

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
 * The diagrams that WalkthroughAutoArrange has decided to arrange and that are not ready yet. useShowStep waits
 * longer for these before it selects a step's elements anyway, since a big diagram takes a while to arrange.
 */
const arrangingDiagrams = createObservableIdSet();

export const setDiagramArranging = arrangingDiagrams.setMember;

export const useDiagramArranging = arrangingDiagrams.useMember;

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

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

import org.eclipse.sirius.components.core.api.IIdentityService;
import org.eclipse.sirius.components.emf.services.api.IEMFEditingContext;
import org.eclipse.syson.application.walkthrough.dto.ResolvedWalkthrough;
import org.eclipse.syson.application.walkthrough.dto.ResolvedWalkthroughStep;
import org.eclipse.syson.sysml.Element;
import org.eclipse.syson.sysml.ViewUsage;
import org.springframework.stereotype.Service;

/**
 * Resolves the names of a walkthrough against the model of a project.
 *
 * <p>
 * A step's {@code view} is found when it names a view usage typed by a standard view definition, or by none. Each
 * {@code select} name is found when it names a single element. Reading never creates a diagram: a found view with no
 * diagram has no representation id. Diagrams are created by {@link #ensureDiagrams}, called on upload.
 * </p>
 *
 * @author micro1
 */
@Service
public class WalkthroughResolutionService {

    private final QualifiedNameResolver qualifiedNameResolver;

    private final WalkthroughDiagramService walkthroughDiagramService;

    private final IIdentityService identityService;

    public WalkthroughResolutionService(QualifiedNameResolver qualifiedNameResolver, WalkthroughDiagramService walkthroughDiagramService, IIdentityService identityService) {
        this.qualifiedNameResolver = Objects.requireNonNull(qualifiedNameResolver);
        this.walkthroughDiagramService = Objects.requireNonNull(walkthroughDiagramService);
        this.identityService = Objects.requireNonNull(identityService);
    }

    /**
     * Resolves every step of the document. Never writes.
     *
     * @param editingContext
     *            the editing context holding the project's model
     * @param document
     *            the parsed walkthrough
     * @return the resolved walkthrough, with one resolved step per step of the document
     */
    public ResolvedWalkthrough resolve(IEMFEditingContext editingContext, WalkthroughDocument document) {
        List<ResolvedWalkthroughStep> steps = document.steps().stream()
                .map(step -> this.resolveStep(editingContext, step))
                .toList();
        return new ResolvedWalkthrough(document.title(), steps);
    }

    /**
     * Calls ensureDiagram for every resolvable view; returns true when at least one diagram was created.
     *
     * @param editingContext
     *            the editing context holding the project's model
     * @param document
     *            the parsed walkthrough
     * @return {@code true} when at least one diagram was created
     */
    public boolean ensureDiagrams(IEMFEditingContext editingContext, WalkthroughDocument document) {
        boolean created = false;
        Set<String> viewNames = new LinkedHashSet<>();
        document.steps().stream()
                .map(WalkthroughStepDocument::view)
                .filter(Objects::nonNull)
                .forEach(viewNames::add);
        for (String viewName : viewNames) {
            Optional<ViewUsage> viewUsage = this.findViewUsage(editingContext, viewName);
            if (viewUsage.isPresent() && this.walkthroughDiagramService.isStandardView(viewUsage.get())) {
                boolean hadDiagram = this.walkthroughDiagramService.findDiagramId(editingContext, viewUsage.get()).isPresent();
                boolean hasDiagram = this.walkthroughDiagramService.ensureDiagram(editingContext, viewUsage.get()).isPresent();
                if (!hadDiagram && hasDiagram) {
                    created = true;
                }
            }
        }
        return created;
    }

    /**
     * Every name in the document that does not resolve, in file order, without duplicates.
     *
     * @param editingContext
     *            the editing context holding the project's model
     * @param document
     *            the parsed walkthrough
     * @return the names that were not found
     */
    public List<String> notFound(IEMFEditingContext editingContext, WalkthroughDocument document) {
        Set<String> names = new LinkedHashSet<>();
        this.resolve(editingContext, document).steps().forEach(step -> names.addAll(step.notFound()));
        return List.copyOf(names);
    }

    private ResolvedWalkthroughStep resolveStep(IEMFEditingContext editingContext, WalkthroughStepDocument step) {
        // A name missing more than once in a step (as the view and in the selection, or twice in the selection) is
        // listed once, in first-occurrence order.
        Set<String> notFound = new LinkedHashSet<>();
        String representationId = null;
        if (step.view() != null) {
            Optional<ViewUsage> viewUsage = this.findViewUsage(editingContext, step.view())
                    .filter(this.walkthroughDiagramService::isStandardView);
            if (viewUsage.isPresent()) {
                representationId = this.walkthroughDiagramService.findDiagramId(editingContext, viewUsage.get()).orElse(null);
            } else {
                notFound.add(step.view());
            }
        }
        List<String> selectedElementIds = new ArrayList<>();
        for (String name : step.select()) {
            Optional<Element> element = this.qualifiedNameResolver.resolve(editingContext, name);
            if (element.isPresent()) {
                selectedElementIds.add(this.identityService.getId(element.get()));
            } else {
                notFound.add(name);
            }
        }
        return new ResolvedWalkthroughStep(step.title(), step.text(), representationId, List.copyOf(selectedElementIds), List.copyOf(notFound));
    }

    private Optional<ViewUsage> findViewUsage(IEMFEditingContext editingContext, String name) {
        return this.qualifiedNameResolver.resolve(editingContext, name)
                .filter(ViewUsage.class::isInstance)
                .map(ViewUsage.class::cast);
    }
}

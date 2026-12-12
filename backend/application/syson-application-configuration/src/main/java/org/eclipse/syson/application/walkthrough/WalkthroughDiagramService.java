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

import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

import org.eclipse.sirius.components.core.api.IEditingContext;
import org.eclipse.sirius.components.core.api.IIdentityService;
import org.eclipse.sirius.components.diagrams.Diagram;
import org.eclipse.sirius.web.application.UUIDParser;
import org.eclipse.sirius.web.domain.boundedcontexts.representationdata.RepresentationMetadata;
import org.eclipse.sirius.web.domain.boundedcontexts.representationdata.services.api.IRepresentationMetadataSearchService;
import org.eclipse.sirius.web.domain.boundedcontexts.semanticdata.SemanticData;
import org.eclipse.syson.diagram.services.DiagramMutationDiagramService;
import org.eclipse.syson.services.api.ViewDefinitionKind;
import org.eclipse.syson.sysml.Type;
import org.eclipse.syson.sysml.ViewUsage;
import org.eclipse.syson.util.SysONRepresentationDescriptionIdentifiers;
import org.springframework.data.jdbc.core.mapping.AggregateReference;
import org.springframework.stereotype.Service;

/**
 * Finds and creates the diagram of a view usage.
 *
 * <p>
 * A diagram belongs to a view usage when the target object of its representation metadata is the view usage. When a
 * view usage has several diagrams, the oldest one is used. The kind of diagram follows the first type of the view
 * usage: one of the four standard view definitions, or a General View when the view usage has no type of its own.
 * A view usage typed by any other definition is not a standard view and gets no diagram.
 * </p>
 *
 * @author micro1
 */
@Service
public class WalkthroughDiagramService {

    private static final String VIEW_BASE_TYPE_QN = "Views::View";

    private final IRepresentationMetadataSearchService representationMetadataSearchService;

    private final DiagramMutationDiagramService diagramMutationDiagramService;

    private final IIdentityService identityService;

    public WalkthroughDiagramService(IRepresentationMetadataSearchService representationMetadataSearchService, DiagramMutationDiagramService diagramMutationDiagramService,
            IIdentityService identityService) {
        this.representationMetadataSearchService = Objects.requireNonNull(representationMetadataSearchService);
        this.diagramMutationDiagramService = Objects.requireNonNull(diagramMutationDiagramService);
        this.identityService = Objects.requireNonNull(identityService);
    }

    /**
     * Tells whether the view usage is typed by one of the four standard view definitions, or has no type.
     *
     * @param viewUsage
     *            the view usage
     * @return {@code true} when a diagram can be created for the view usage
     */
    public boolean isStandardView(ViewUsage viewUsage) {
        return this.getDescriptionId(viewUsage).isPresent();
    }

    /**
     * Returns the id of the oldest diagram of the view usage. Never writes.
     *
     * @param editingContext
     *            the editing context holding the view usage
     * @param viewUsage
     *            the view usage
     * @return the id of the diagram, or an empty optional when the view usage has none
     */
    public Optional<String> findDiagramId(IEditingContext editingContext, ViewUsage viewUsage) {
        Optional<String> result = Optional.empty();
        Optional<AggregateReference<SemanticData, UUID>> semanticData = new UUIDParser().parse(editingContext.getId()).map(AggregateReference::to);
        if (semanticData.isPresent() && viewUsage != null) {
            List<RepresentationMetadata> metadata = this.representationMetadataSearchService
                    .findAllRepresentationMetadataBySemanticDataAndTargetObjectId(semanticData.get(), this.identityService.getId(viewUsage));
            result = metadata.stream()
                    .filter(representationMetadata -> Diagram.KIND.equals(representationMetadata.getKind()))
                    .min(Comparator.comparing(RepresentationMetadata::getCreatedOn, Comparator.nullsLast(Comparator.naturalOrder())))
                    .map(RepresentationMetadata::getRepresentationMetadataId)
                    .map(UUID::toString);
        }
        return result;
    }

    /**
     * Creates the diagram when the view has none. Empty when the view's definition is not a standard kind.
     *
     * @param editingContext
     *            the editing context holding the view usage
     * @param viewUsage
     *            the view usage
     * @return the id of the existing or created diagram, or an empty optional
     */
    public Optional<String> ensureDiagram(IEditingContext editingContext, ViewUsage viewUsage) {
        Optional<String> result = Optional.empty();
        Optional<String> descriptionId = this.getDescriptionId(viewUsage);
        if (descriptionId.isPresent()) {
            result = this.findDiagramId(editingContext, viewUsage);
            if (result.isEmpty()) {
                // createDiagram persists the diagram and its metadata but returns the view usage, so read the id back.
                this.diagramMutationDiagramService.createDiagram(viewUsage, editingContext, descriptionId.get());
                result = this.findDiagramId(editingContext, viewUsage);
            }
        }
        return result;
    }

    private Optional<String> getDescriptionId(ViewUsage viewUsage) {
        Optional<String> result = Optional.empty();
        if (viewUsage != null) {
            List<Type> types = viewUsage.getType();
            ViewDefinitionKind kind;
            // A view usage with no type of its own still has the library base type Views::View, through its implicit
            // subsetting of Views::views; it counts as a General View.
            if (types == null || types.isEmpty() || VIEW_BASE_TYPE_QN.equals(types.get(0).getQualifiedName())) {
                kind = ViewDefinitionKind.GENERAL_VIEW;
            } else {
                // getKind compares the qualified name with the four standard names; any other name is not a standard kind.
                kind = ViewDefinitionKind.getKind(types.get(0).getQualifiedName());
            }
            if (kind != null) {
                result = Optional.of(switch (kind) {
                    case GENERAL_VIEW -> SysONRepresentationDescriptionIdentifiers.GENERAL_VIEW_DIAGRAM_DESCRIPTION_ID;
                    case INTERCONNECTION_VIEW -> SysONRepresentationDescriptionIdentifiers.INTERCONNECTION_VIEW_DIAGRAM_DESCRIPTION_ID;
                    case ACTION_FLOW_VIEW -> SysONRepresentationDescriptionIdentifiers.ACTION_FLOW_VIEW_DIAGRAM_DESCRIPTION_ID;
                    case STATE_TRANSITION_VIEW -> SysONRepresentationDescriptionIdentifiers.STATE_TRANSITION_VIEW_DIAGRAM_DESCRIPTION_ID;
                });
            }
        }
        return result;
    }
}

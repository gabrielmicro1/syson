/*******************************************************************************
 * Copyright (c) 2026 Obeo.
 * This program and the accompanying materials
 * are made available under the terms of the Eclipse Public License v2.0
 * which accompanies this distribution, and is available at
 * https://www.eclipse.org/legal/epl-2.0/
 *
 * SPDX-License-Identifier: EPL-2.0
 *
 * Contributors:
 *     Obeo - initial API and implementation
 *******************************************************************************/
package org.eclipse.syson.sysml.services;

import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

import org.eclipse.sirius.components.emf.services.api.IEMFEditingContext;
import org.eclipse.sirius.components.representations.Message;
import org.eclipse.sirius.components.representations.MessageLevel;
import org.eclipse.syson.sysml.ASTTransformer;
import org.eclipse.syson.sysml.Element;
import org.eclipse.syson.sysml.Package;
import org.eclipse.syson.sysml.Type;
import org.eclipse.syson.sysml.SysmlToAst;
import org.eclipse.syson.sysml.metamodel.services.textual.utils.Status;
import org.eclipse.syson.sysml.services.api.ISysMLTextImporter;
import org.springframework.stereotype.Service;

/**
 * syside-based implementation of {@code ISysMLTextImporter}.
 *
 * @author pcdavid
 */
@Service
public class SysideSysMLTextImporter implements ISysMLTextImporter {
    private final SysmlToAst sysmlToAst;

    public SysideSysMLTextImporter(SysmlToAst sysmlToAst) {
        this.sysmlToAst = Objects.requireNonNull(sysmlToAst);
    }

    @Override
    public List<Element> importSysMLText(IEMFEditingContext emfEditingContext, Element parentElement, String textualContent, List<Message> messages) {
        List<Element> newObjects = List.of();

        // Phase 1: parse the raw text into a JSON AST using syside-cli
        // A snippet is parsed on its own. Inside a definition or usage it is wrapped in a definition of the same kind, so
        // that members only valid there (transitions in a state, docs in any body) parse, and the wrapper's relationships
        // are then moved into the parent, where names resolve against the parent's scope.
        String wrapper = this.getWrapperKeyword(parentElement);
        String text = textualContent;
        if (wrapper != null) {
            text = wrapper + " SysONInsertWrapper {\n" + textualContent + "\n}";
        }
        var inputStream = new ByteArrayInputStream(text.getBytes());
        var astParsingResult = this.sysmlToAst.convert(inputStream, ".sysml");
        messages.addAll(this.toMessages(astParsingResult.reports()));

        // Phase 2: convert the resulting JSON AST into actual SySMLv2 Elements and integrate them into
        // parentElement.
        if (astParsingResult.ast().isPresent()) {
            var transformer = new ASTTransformer();
            if (wrapper != null) {
                newObjects = transformer.convertToElements(astParsingResult.ast().get(), parentElement, this::unwrap, (reported) -> Boolean.FALSE);
            } else {
                newObjects = transformer.convertToElements(astParsingResult.ast().get(), parentElement);
            }
            messages.addAll(transformer.getTransformationMessages());
        }

        return newObjects;
    }

    /**
     * The keyword of a definition whose body accepts the same members as the given parent, or null when the snippet is
     * parsed as is (inside a package).
     */
    private String getWrapperKeyword(Element parent) {
        String keyword = null;
        if (parent instanceof Type && !(parent instanceof Package)) {
            String name = parent.eClass().getName();
            if (name.contains("State")) {
                keyword = "state def";
            } else if (name.contains("UseCase")) {
                keyword = "use case def";
            } else if (name.contains("Analysis")) {
                keyword = "analysis def";
            } else if (name.contains("Verification")) {
                keyword = "verification def";
            } else if (name.contains("Action") || name.contains("Perform")) {
                keyword = "action def";
            } else if (name.contains("Requirement") || name.contains("Concern")) {
                keyword = "requirement def";
            } else if (name.contains("Constraint")) {
                keyword = "constraint def";
            } else if (name.contains("Calculation")) {
                keyword = "calc def";
            } else if (name.contains("Interface")) {
                keyword = "interface def";
            } else if (name.contains("Connection")) {
                keyword = "connection def";
            } else if (name.contains("Port")) {
                keyword = "port def";
            } else if (name.contains("Enumeration")) {
                keyword = "enum def";
            } else if (name.contains("Attribute")) {
                keyword = "attribute def";
            } else if (name.contains("Item")) {
                keyword = "item def";
            } else {
                keyword = "part def";
            }
        }
        return keyword;
    }

    /**
     * Replaces the wrapper definition by its relationships, which keep their kind (feature, state subaction, owning
     * membership of a doc...) when they move into the parent.
     */
    private List<Element> unwrap(List<Element> contents) {
        List<Element> relationships = new ArrayList<>();
        for (Element content : contents) {
            relationships.addAll(content.getOwnedRelationship());
        }
        return relationships;
    }

    private List<Message> toMessages(List<Status> reports) {
        return reports.stream().map((Status status) -> {
            return switch (status.severity()) {
                case INFO -> new Message(status.message(), MessageLevel.INFO);
                case WARNING -> new Message(status.message(), MessageLevel.WARNING);
                case ERROR -> new Message(status.message(), MessageLevel.ERROR);
                default -> null;
            };
        }).filter(Objects::nonNull).toList();
    }
}

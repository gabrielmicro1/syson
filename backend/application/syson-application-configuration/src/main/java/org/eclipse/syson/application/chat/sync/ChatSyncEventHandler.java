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
package org.eclipse.syson.application.chat.sync;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Stream;

import org.eclipse.emf.common.util.TreeIterator;
import org.eclipse.emf.ecore.EAttribute;
import org.eclipse.emf.ecore.EObject;
import org.eclipse.emf.ecore.EReference;
import org.eclipse.emf.ecore.EStructuralFeature;
import org.eclipse.emf.ecore.resource.Resource;
import org.eclipse.sirius.components.collaborative.api.ChangeDescription;
import org.eclipse.sirius.components.collaborative.api.IEditingContextEventHandler;
import org.eclipse.sirius.components.core.api.IEditingContext;
import org.eclipse.sirius.components.core.api.IInput;
import org.eclipse.sirius.components.core.api.IPayload;
import org.eclipse.sirius.components.emf.services.api.IEMFEditingContext;
import org.eclipse.syson.services.api.ISysONResourceService;
import org.eclipse.syson.sysml.Element;
import org.eclipse.syson.sysml.Namespace;
import org.eclipse.syson.sysml.metamodel.services.textual.SysMLElementSerializer;
import org.eclipse.syson.sysml.metamodel.services.textual.SysMLSerializingOptions;
import org.eclipse.syson.sysml.metamodel.services.textual.utils.FileNameDeresolver;
import org.eclipse.syson.sysml.metamodel.util.ElementUtil;
import org.springframework.stereotype.Service;

import reactor.core.publisher.Sinks.Many;
import reactor.core.publisher.Sinks.One;

/**
 * Answers the chat sync queries: the index of the project's own model, and the text of one element. Never writes.
 *
 * <p>
 * The project's own model is every element under a root namespace of a resource that is neither a standard library nor
 * a referenced library. An element's signature digests its own attribute values and the ids of the elements its
 * non-containment references point to (derived and transient features left out), so it changes when the element
 * changes but not when one of its children does.
 * </p>
 *
 * @author micro1
 */
@Service
public class ChatSyncEventHandler implements IEditingContextEventHandler {

    private static final SysMLSerializingOptions OPTIONS = new SysMLSerializingOptions.Builder()
            .lineSeparator("\n")
            .nameDeresolver(new FileNameDeresolver())
            .indentation("    ")
            .needEscapeCharacter(true)
            .build();

    private final ISysONResourceService sysONResourceService;

    public ChatSyncEventHandler(ISysONResourceService sysONResourceService) {
        this.sysONResourceService = Objects.requireNonNull(sysONResourceService);
    }

    @Override
    public boolean canHandle(IEditingContext editingContext, IInput input) {
        return input instanceof ChatSyncIndexInput || input instanceof ChatSyncTextInput;
    }

    @Override
    public void handle(One<IPayload> payloadSink, Many<ChangeDescription> changeDescriptionSink, IEditingContext editingContext, IInput input) {
        IPayload payload;
        if (input instanceof ChatSyncTextInput textInput) {
            String text = null;
            if (editingContext instanceof IEMFEditingContext emfEditingContext) {
                text = this.ownElements(emfEditingContext)
                        .filter(element -> textInput.elementId().equals(element.getElementId()))
                        .findFirst()
                        .map(element -> new SysMLElementSerializer(OPTIONS, status -> {
                        }).doSwitch(element))
                        .orElse(null);
            }
            payload = new ChatSyncTextPayload(input.id(), text);
        } else {
            List<ChatSyncEntry> entries = new ArrayList<>();
            if (editingContext instanceof IEMFEditingContext emfEditingContext) {
                MessageDigest digest = this.sha1();
                this.ownElements(emfEditingContext).forEach(element -> entries.add(this.entry(element, digest)));
            }
            payload = new ChatSyncIndexPayload(input.id(), entries);
        }
        // A query: no change description is emitted.
        payloadSink.tryEmitValue(payload);
    }

    private Stream<Element> ownElements(IEMFEditingContext editingContext) {
        List<Element> elements = new ArrayList<>();
        for (Resource resource : editingContext.getDomain().getResourceSet().getResources()) {
            if (!ElementUtil.isStandardLibraryResource(resource) && !this.sysONResourceService.isFromReferencedLibrary(editingContext, resource)) {
                for (EObject root : resource.getContents()) {
                    if (root instanceof Namespace namespace && namespace.eContainer() == null) {
                        elements.add(namespace);
                        TreeIterator<EObject> iterator = namespace.eAllContents();
                        while (iterator.hasNext()) {
                            if (iterator.next() instanceof Element element) {
                                elements.add(element);
                            }
                        }
                    }
                }
            }
        }
        return elements.stream();
    }

    private ChatSyncEntry entry(Element element, MessageDigest digest) {
        String owner = Optional.ofNullable(element.eContainer())
                .filter(Element.class::isInstance)
                .map(Element.class::cast)
                .map(Element::getElementId)
                .orElse("");
        return new ChatSyncEntry(element.getElementId(), element.eClass().getName(), Objects.toString(element.getName(), ""),
                Objects.toString(element.getQualifiedName(), ""), owner, this.signature(element, digest));
    }

    private String signature(Element element, MessageDigest digest) {
        StringBuilder builder = new StringBuilder();
        for (EStructuralFeature feature : element.eClass().getEAllStructuralFeatures()) {
            boolean own = !feature.isDerived() && !feature.isTransient() && !feature.isVolatile();
            if (own && feature instanceof EAttribute && element.eIsSet(feature)) {
                builder.append(feature.getName()).append('=').append(element.eGet(feature)).append(';');
            } else if (own && feature instanceof EReference reference && !reference.isContainment() && !reference.isContainer() && element.eIsSet(feature)) {
                builder.append(feature.getName()).append('=');
                Object value = element.eGet(feature);
                List<?> targets = value instanceof List<?> list ? list : List.of(value);
                for (Object target : targets) {
                    builder.append(target instanceof Element targetElement ? targetElement.getElementId() : String.valueOf(target)).append(',');
                }
                builder.append(';');
            }
        }
        digest.reset();
        return HexFormat.of().formatHex(digest.digest(builder.toString().getBytes(StandardCharsets.UTF_8)), 0, 8);
    }

    private MessageDigest sha1() {
        try {
            return MessageDigest.getInstance("SHA-1");
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }
}

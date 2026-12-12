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
import java.util.stream.Stream;

import org.eclipse.emf.ecore.resource.Resource;
import org.eclipse.sirius.components.emf.services.api.IEMFEditingContext;
import org.eclipse.syson.services.api.ISysONResourceService;
import org.eclipse.syson.sysml.Element;
import org.eclipse.syson.sysml.Membership;
import org.eclipse.syson.sysml.Namespace;
import org.eclipse.syson.sysml.Type;
import org.eclipse.syson.sysml.Usage;
import org.eclipse.syson.sysml.metamodel.util.ElementUtil;
import org.springframework.stereotype.Service;

/**
 * Resolves a SysML v2 qualified name, such as {@code Shaft::shaft::fanRoom}, to an element of the project's own model.
 *
 * <p>
 * The first segment names a member of a root namespace in a resource of the project's model; standard library resources
 * and resources of referenced libraries are not searched. Each later segment names a member of the element found so far:
 * an owned member, an inherited member when that element is a type, or, for a usage, a member of one of its types. Names
 * are compared with {@link Element#getName()} only. Resolution walks the one path the name describes; it never scans
 * the whole model. A name that matches nothing, or more than one element at any segment, is not found.
 * </p>
 *
 * <p>
 * When a type inherits two different members with the same name, SysON's membership computation keeps the first, so
 * such a name resolves to that member instead of being reported as not found. Names reachable only through a
 * {@code public import} do not resolve.
 * </p>
 *
 * @author micro1
 */
@Service
public class QualifiedNameResolver {

    private static final String SEPARATOR = "::";

    private static final char QUOTE = '\'';

    private static final char BACKSLASH = '\\';

    private final ISysONResourceService sysONResourceService;

    public QualifiedNameResolver(ISysONResourceService sysONResourceService) {
        this.sysONResourceService = Objects.requireNonNull(sysONResourceService);
    }

    /**
     * Splits on '::' outside single quotes and unescapes each segment.
     *
     * <p>
     * A segment in single quotes is an unrestricted name: the quotes are removed and its escape sequences ({@code \'},
     * {@code \"}, {@code \\}, {@code \b}, {@code \f}, {@code \t}, {@code \n}, {@code \r}) are replaced by the characters
     * they stand for. Spaces around an unquoted segment are ignored.
     * </p>
     *
     * @param qualifiedName
     *            the qualified name, may be {@code null}
     * @return the segments, or an empty list when the name is {@code null} or malformed (blank, an empty segment, an
     *         unterminated quote, or text after a closing quote)
     */
    public List<String> segments(String qualifiedName) {
        List<String> result = new ArrayList<>();
        boolean malformed = qualifiedName == null || qualifiedName.isBlank();
        int index = 0;
        while (!malformed && index <= qualifiedName.length()) {
            int separatorIndex = this.findSeparator(qualifiedName, index);
            if (separatorIndex < 0) {
                malformed = true;
            } else {
                Optional<String> segment = this.unescape(qualifiedName.substring(index, separatorIndex).strip());
                if (segment.isEmpty()) {
                    malformed = true;
                } else {
                    result.add(segment.get());
                }
                index = separatorIndex + SEPARATOR.length();
            }
        }
        if (malformed) {
            result = List.of();
        }
        return result;
    }

    /**
     * Empty when the name matches nothing or more than one element.
     *
     * @param editingContext
     *            the editing context holding the project's model
     * @param qualifiedName
     *            the qualified name to resolve, may be {@code null}
     * @return the single element the name designates, or an empty optional
     */
    public Optional<Element> resolve(IEMFEditingContext editingContext, String qualifiedName) {
        List<String> segments = this.segments(qualifiedName);
        Optional<Element> current = Optional.empty();
        if (!segments.isEmpty() && editingContext != null) {
            current = this.findTopLevel(editingContext, segments.get(0));
            for (int i = 1; i < segments.size() && current.isPresent(); i++) {
                current = this.findMember(current.get(), segments.get(i));
            }
        }
        return current;
    }

    /**
     * Returns the index of the next separator outside quotes, the length of the name when there is none, or -1 when a
     * quote is not terminated.
     */
    private int findSeparator(String name, int start) {
        int result = name.length();
        boolean inQuotes = false;
        int i = start;
        while (i < name.length()) {
            char c = name.charAt(i);
            if (inQuotes && c == BACKSLASH) {
                i++;
            } else if (c == QUOTE) {
                inQuotes = !inQuotes;
            } else if (!inQuotes && name.startsWith(SEPARATOR, i)) {
                result = i;
                break;
            }
            i++;
        }
        if (inQuotes) {
            result = -1;
        }
        return result;
    }

    /**
     * Unescapes one segment; empty when the segment is empty or malformed.
     */
    private Optional<String> unescape(String segment) {
        Optional<String> result = Optional.empty();
        if (segment.length() >= 2 && segment.charAt(0) == QUOTE && segment.charAt(segment.length() - 1) == QUOTE) {
            result = this.unescapeQuotedBody(segment.substring(1, segment.length() - 1));
        } else if (!segment.isEmpty() && segment.indexOf(QUOTE) < 0) {
            result = Optional.of(segment);
        }
        return result;
    }

    /**
     * Unescapes the text between the quotes of an unrestricted name; empty when it is empty or malformed.
     */
    private Optional<String> unescapeQuotedBody(String body) {
        StringBuilder builder = new StringBuilder();
        boolean malformed = false;
        int i = 0;
        while (i < body.length()) {
            char c = body.charAt(i);
            if (c == BACKSLASH && i + 1 < body.length()) {
                builder.append(this.escapedCharacter(body.charAt(i + 1)));
                i++;
            } else if (c == QUOTE || c == BACKSLASH) {
                // An unescaped quote inside the name, or a trailing backslash, means text after a closing quote.
                malformed = true;
            } else {
                builder.append(c);
            }
            i++;
        }
        Optional<String> result = Optional.empty();
        if (!malformed && !builder.isEmpty()) {
            result = Optional.of(builder.toString());
        }
        return result;
    }

    private String escapedCharacter(char c) {
        return switch (c) {
            case 'b' -> "\b";
            case 'f' -> "\f";
            case 't' -> "\t";
            case 'n' -> "\n";
            case 'r' -> "\r";
            case QUOTE, '"', BACKSLASH -> String.valueOf(c);
            default -> String.valueOf(BACKSLASH) + c;
        };
    }

    private Optional<Element> findTopLevel(IEMFEditingContext editingContext, String name) {
        Set<Element> matches = new LinkedHashSet<>();
        for (Resource resource : editingContext.getDomain().getResourceSet().getResources()) {
            if (!ElementUtil.isStandardLibraryResource(resource)) {
                List<Element> resourceMatches = resource.getContents().stream()
                        .filter(Namespace.class::isInstance)
                        .map(Namespace.class::cast)
                        .filter(namespace -> namespace.eContainer() == null)
                        .flatMap(namespace -> this.named(namespace.getOwnedMember().stream(), name))
                        .toList();
                // Checked only for resources with a match: it may query the libraries of the project.
                if (!resourceMatches.isEmpty() && !this.sysONResourceService.isFromReferencedLibrary(editingContext, resource)) {
                    matches.addAll(resourceMatches);
                }
            }
        }
        return this.single(matches);
    }

    private Optional<Element> findMember(Element parent, String name) {
        Set<Element> matches = this.ownedOrInheritedMembers(parent, name);
        if (matches.isEmpty() && parent instanceof Usage usage) {
            for (Type type : usage.getType()) {
                matches.addAll(this.ownedOrInheritedMembers(type, name));
            }
        }
        return this.single(matches);
    }

    private Set<Element> ownedOrInheritedMembers(Element parent, String name) {
        Set<Element> matches = new LinkedHashSet<>();
        if (parent instanceof Namespace namespace) {
            this.named(namespace.getOwnedMember().stream(), name).forEach(matches::add);
        }
        if (parent instanceof Type type) {
            Stream<Element> inheritedMembers = type.getInheritedMembership().stream()
                    .map(Membership::getMemberElement)
                    .filter(Objects::nonNull);
            this.named(inheritedMembers, name).forEach(matches::add);
        }
        return matches;
    }

    private Stream<Element> named(Stream<Element> elements, String name) {
        return elements.filter(element -> name.equals(element.getName()));
    }

    private Optional<Element> single(Set<Element> matches) {
        Optional<Element> result = Optional.empty();
        if (matches.size() == 1) {
            result = Optional.of(matches.iterator().next());
        }
        return result;
    }
}

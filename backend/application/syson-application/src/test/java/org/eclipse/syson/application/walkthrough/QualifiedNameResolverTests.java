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

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.eclipse.emf.common.command.BasicCommandStack;
import org.eclipse.emf.ecore.resource.Resource;
import org.eclipse.emf.ecore.resource.ResourceSet;
import org.eclipse.emf.edit.domain.AdapterFactoryEditingDomain;
import org.eclipse.emf.edit.provider.ComposedAdapterFactory;
import org.eclipse.sirius.web.application.editingcontext.EditingContext;
import org.eclipse.sirius.web.domain.boundedcontexts.semanticdata.SemanticData;
import org.eclipse.sirius.web.library.domain.Library;
import org.eclipse.sirius.web.library.domain.services.api.ILibrarySearchService;
import org.eclipse.syson.application.services.SysONResourceService;
import org.eclipse.syson.data.generator.SysMLResourceSetProvider;
import org.eclipse.syson.sysml.ASTTransformer;
import org.eclipse.syson.sysml.AstParsingResult;
import org.eclipse.syson.sysml.Element;
import org.eclipse.syson.sysml.Namespace;
import org.eclipse.syson.sysml.Package;
import org.eclipse.syson.sysml.PartDefinition;
import org.eclipse.syson.sysml.PartUsage;
import org.eclipse.syson.sysml.SysmlToAst;
import org.eclipse.syson.sysml.ViewUsage;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jdbc.core.mapping.AggregateReference;

/**
 * Tests of {@link QualifiedNameResolver}.
 *
 * <p>
 * The model is imported from SysML text with the same importer as a SysML file upload, into a resource set that also
 * holds the standard libraries. No Spring context is needed.
 * </p>
 *
 * @author micro1
 */
public class QualifiedNameResolverTests {

    private static final String MODEL = """
            package Shaft {
                part def FanRoom { part fan1; }
                part shaft { part fanRoom : FanRoom; part fanRoom2 : FanRoom; }
                package 'Fan :: room' { part 'main fan'; }
                package Dup { part x; attribute x; }
                package Views { view systemContext; }
            }
            """;

    private static EditingContext editingContext;

    private static Package shaftPackage;

    private final QualifiedNameResolver resolver = new QualifiedNameResolver(new SysONResourceService(new LibrarySearchServiceNoOp()));

    @BeforeAll
    static void createModel() {
        ResourceSet resourceSet = new SysMLResourceSetProvider().createSysMLResourceSet(true);
        AstParsingResult astResult = new SysmlToAst(null).convert(new ByteArrayInputStream(MODEL.getBytes(StandardCharsets.UTF_8)), "sysml");
        Resource resource = new ASTTransformer().convertResource(astResult.ast().orElseThrow(), resourceSet);
        AdapterFactoryEditingDomain editingDomain = new AdapterFactoryEditingDomain(new ComposedAdapterFactory(), new BasicCommandStack(), resourceSet);
        editingContext = new EditingContext(UUID.randomUUID().toString(), editingDomain, Map.of(), List.of());
        Namespace rootNamespace = (Namespace) resource.getContents().get(0);
        shaftPackage = ownedMember(rootNamespace, "Shaft", Package.class);
    }

    private static <T extends Element> T ownedMember(Namespace namespace, String name, Class<T> type) {
        return namespace.getOwnedMember().stream()
                .filter(type::isInstance)
                .map(type::cast)
                .filter(member -> name.equals(member.getName()))
                .findFirst()
                .orElseThrow();
    }

    private Optional<Element> resolve(String qualifiedName) {
        return this.resolver.resolve(editingContext, qualifiedName);
    }

    @Test
    @DisplayName("Segments are split on '::' outside single quotes and unquoted")
    public void segmentsHonourQuotes() {
        assertThat(this.resolver.segments("Shaft::'Fan :: room'::'main fan'")).containsExactly("Shaft", "Fan :: room", "main fan");
    }

    @Test
    @DisplayName("A one-segment name resolves to the top-level package")
    public void topLevelPackage() {
        assertThat(this.resolve("Shaft")).containsSame(shaftPackage);
    }

    @Test
    @DisplayName("A path of owned members resolves to the part usage")
    public void ownedPartUsage() {
        PartUsage fanRoom = ownedMember(ownedMember(shaftPackage, "shaft", PartUsage.class), "fanRoom", PartUsage.class);
        assertThat(this.resolve("Shaft::shaft::fanRoom")).containsSame(fanRoom);
    }

    @Test
    @DisplayName("A member declared on the definition of a usage resolves through the usage")
    public void inheritedMember() {
        PartUsage fan1 = ownedMember(ownedMember(shaftPackage, "FanRoom", PartDefinition.class), "fan1", PartUsage.class);
        assertThat(this.resolve("Shaft::shaft::fanRoom::fan1")).containsSame(fan1);
    }

    @Test
    @DisplayName("Quoted segments resolve to elements whose names contain '::' and spaces")
    public void quotedNames() {
        PartUsage mainFan = ownedMember(ownedMember(shaftPackage, "Fan :: room", Package.class), "main fan", PartUsage.class);
        assertThat(this.resolve("Shaft::'Fan :: room'::'main fan'")).containsSame(mainFan);
    }

    @Test
    @DisplayName("A view usage resolves")
    public void viewUsage() {
        ViewUsage systemContext = ownedMember(ownedMember(shaftPackage, "Views", Package.class), "systemContext", ViewUsage.class);
        assertThat(this.resolve("Shaft::Views::systemContext")).containsSame(systemContext);
    }

    @Test
    @DisplayName("A bare name of a nested element is not searched for")
    public void bareNestedNameIsNotFound() {
        assertThat(this.resolve("fan1")).isEmpty();
    }

    @Test
    @DisplayName("A missing member is not found")
    public void missingMemberIsNotFound() {
        assertThat(this.resolve("Shaft::shaft::missing")).isEmpty();
    }

    @Test
    @DisplayName("Two elements with the same name are not found")
    public void ambiguousNameIsNotFound() {
        assertThat(this.resolve("Shaft::Dup::x")).isEmpty();
    }

    @Test
    @DisplayName("Elements of the standard libraries are not found")
    public void standardLibraryIsNotSearched() {
        assertThat(this.resolve("ScalarValues::Real")).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = { "", "::", "Shaft::" })
    @DisplayName("Malformed names are not found and throw no exception")
    public void malformedNamesAreNotFound(String qualifiedName) {
        assertThat(this.resolve(qualifiedName)).isEmpty();
    }

    /**
     * A library search service that knows no library, as in a project that references none.
     *
     * @author micro1
     */
    private static final class LibrarySearchServiceNoOp implements ILibrarySearchService {

        @Override
        public Page<Library> findAll(Pageable pageable) {
            return new PageImpl<>(List.of());
        }

        @Override
        public boolean existsByNamespaceAndNameAndVersion(String namespace, String name, String version) {
            return false;
        }

        @Override
        public Optional<Library> findByNamespaceAndNameAndVersion(String namespace, String name, String version) {
            return Optional.empty();
        }

        @Override
        public Optional<Library> findBySemanticData(AggregateReference<SemanticData, UUID> semanticData) {
            return Optional.empty();
        }

        @Override
        public Page<Library> findAllByNamespaceAndName(String namespace, String name, Pageable pageable) {
            return new PageImpl<>(List.of());
        }

        @Override
        public List<Library> findAllById(Iterable<UUID> ids) {
            return List.of();
        }

        @Override
        public Optional<Library> findById(UUID id) {
            return Optional.empty();
        }
    }
}

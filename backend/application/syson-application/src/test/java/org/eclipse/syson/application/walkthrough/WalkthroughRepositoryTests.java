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
import static org.assertj.core.api.Assertions.assertThatCode;

import java.util.UUID;

import org.eclipse.sirius.web.tests.services.api.IGivenInitialServerState;
import org.eclipse.syson.AbstractIntegrationTests;
import org.eclipse.syson.application.data.NewObjectAsTextProjectData;
import org.eclipse.syson.tests.api.GivenSysONServer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Integration tests for {@link WalkthroughRepository}.
 *
 * @author micro1
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
public class WalkthroughRepositoryTests extends AbstractIntegrationTests {

    private static final UUID EDITING_CONTEXT_ID = UUID.fromString(NewObjectAsTextProjectData.EDITING_CONTEXT_ID);

    @Autowired
    private IGivenInitialServerState givenInitialServerState;

    @Autowired
    private WalkthroughRepository walkthroughRepository;

    @Autowired
    private JdbcClient jdbcClient;

    @BeforeEach
    public void beforeEach() {
        this.givenInitialServerState.initialize();
    }

    @DisplayName("GIVEN a project, WHEN a walkthrough is saved, THEN its content can be read back")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testSaveThenFind() {
        assertThat(this.walkthroughRepository.findContent(EDITING_CONTEXT_ID)).isEmpty();

        this.walkthroughRepository.save(EDITING_CONTEXT_ID, "{\"title\":\"first\"}");

        assertThat(this.walkthroughRepository.findContent(EDITING_CONTEXT_ID)).contains("{\"title\":\"first\"}");
        assertThat(this.rowCount()).isEqualTo(1);
    }

    @DisplayName("GIVEN a project with a walkthrough, WHEN another one is saved, THEN only the second is kept")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testSaveTwiceKeepsOneRow() {
        this.walkthroughRepository.save(EDITING_CONTEXT_ID, "first");
        this.walkthroughRepository.save(EDITING_CONTEXT_ID, "second");

        assertThat(this.walkthroughRepository.findContent(EDITING_CONTEXT_ID)).contains("second");
        assertThat(this.rowCount()).isEqualTo(1);
    }

    @DisplayName("GIVEN a project with a walkthrough, WHEN it is deleted, THEN nothing is found")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testDelete() {
        this.walkthroughRepository.save(EDITING_CONTEXT_ID, "content");
        this.walkthroughRepository.delete(EDITING_CONTEXT_ID);

        assertThat(this.walkthroughRepository.findContent(EDITING_CONTEXT_ID)).isEmpty();
        assertThat(this.rowCount()).isZero();
    }

    @DisplayName("GIVEN a project without walkthrough, WHEN delete is called, THEN no error occurs")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testDeleteWhenAbsent() {
        assertThatCode(() -> this.walkthroughRepository.delete(EDITING_CONTEXT_ID)).doesNotThrowAnyException();
    }

    @DisplayName("GIVEN a project with a walkthrough, WHEN its semantic data is deleted, THEN the walkthrough row is removed")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testCascadeOnSemanticDataDeletion() {
        this.walkthroughRepository.save(EDITING_CONTEXT_ID, "content");
        assertThat(this.rowCount()).isEqualTo(1);

        this.jdbcClient.sql("DELETE FROM project_semantic_data WHERE semantic_data_id = ?").param(EDITING_CONTEXT_ID).update();
        this.jdbcClient.sql("DELETE FROM document WHERE semantic_data_id = ?").param(EDITING_CONTEXT_ID).update();
        this.jdbcClient.sql("DELETE FROM semantic_data_domain WHERE semantic_data_id = ?").param(EDITING_CONTEXT_ID).update();
        this.jdbcClient.sql("DELETE FROM semantic_data WHERE id = ?").param(EDITING_CONTEXT_ID).update();

        assertThat(this.rowCount()).isZero();
    }

    @DisplayName("GIVEN the application started, THEN both Sirius Web's and the walkthrough change logs have run")
    @GivenSysONServer({ NewObjectAsTextProjectData.SCRIPT_PATH })
    @Test
    public void testBothChangeLogsRan() {
        var filenames = this.jdbcClient.sql("SELECT filename FROM databasechangelog").query(String.class).list();

        assertThat(filenames).anyMatch(name -> name.contains("db/changelog/2024.3/01-initial-schema.xml"));
        assertThat(filenames).anyMatch(name -> name.contains("db/syson/walkthrough.changelog.xml"));
    }

    private long rowCount() {
        return this.jdbcClient.sql("SELECT count(*) FROM syson_walkthrough").query(Long.class).single();
    }
}

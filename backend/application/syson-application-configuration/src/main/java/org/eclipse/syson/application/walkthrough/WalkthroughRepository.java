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

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Stores one walkthrough (a JSON text) per project, in the table {@code syson_walkthrough}.
 *
 * <p>
 * The key is the editing context id, which is the id of the project's semantic data. The row is removed with it.
 * </p>
 *
 * @author micro1
 */
@Service
public class WalkthroughRepository {

    private final JdbcClient jdbcClient;

    public WalkthroughRepository(JdbcClient jdbcClient) {
        this.jdbcClient = Objects.requireNonNull(jdbcClient);
    }

    public Optional<String> findContent(UUID editingContextId) {
        return this.jdbcClient.sql("SELECT content FROM syson_walkthrough WHERE editing_context_id = ?")
                .param(editingContextId)
                .query(String.class)
                .optional();
    }

    /**
     * Inserts the walkthrough of the project, or replaces the one already stored.
     */
    public void save(UUID editingContextId, String content) {
        String sql = """
                INSERT INTO syson_walkthrough (editing_context_id, content, last_modified_on) VALUES (?, ?, ?)
                ON CONFLICT (editing_context_id) DO UPDATE SET content = EXCLUDED.content, last_modified_on = EXCLUDED.last_modified_on
                """;
        this.jdbcClient.sql(sql)
                .param(editingContextId)
                .param(content)
                .param(Timestamp.from(Instant.now()))
                .update();
    }

    /**
     * Removes the walkthrough of the project, if any.
     */
    public void delete(UUID editingContextId) {
        this.jdbcClient.sql("DELETE FROM syson_walkthrough WHERE editing_context_id = ?")
                .param(editingContextId)
                .update();
    }
}

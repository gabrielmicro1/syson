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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Tests of {@link WalkthroughParser}.
 *
 * @author micro1
 */
public class WalkthroughParserTests {

    private static final String VERSION_1 = "\"version\": 1";

    private static final String TITLE_T = "\"title\": \"T\"";

    private static final String VALID_STEP = "{ \"title\": \"S\", \"text\": \"x\" }";

    private final WalkthroughParser parser = new WalkthroughParser();

    private String walkthrough(String... fields) {
        return "{" + String.join(", ", fields) + "}";
    }

    private void assertSingleError(WalkthroughParseResult result, String... fragments) {
        assertEquals(1, result.errors().size(), result.errors().toString());
        for (String fragment : fragments) {
            assertTrue(result.errors().get(0).contains(fragment), "'" + fragment + "' not in: " + result.errors().get(0));
        }
        assertNull(result.document());
    }

    @Test
    @DisplayName("GIVEN the example of the specification, WHEN parsing, THEN the document is returned without errors or warnings")
    public void specificationExample() {
        String content = """
                {
                  "version": 1,
                  "title": "Tunnel vent shaft",
                  "steps": [
                    {
                      "title": "The fan",
                      "text": "The fan draws air from the tunnel... Look at **Details** for its rated flow.",
                      "view": "VentShaft::Views::systemContext",
                      "select": ["VentShaft::Parts::fan"]
                    }
                  ]
                }
                """;
        WalkthroughParseResult result = this.parser.parse(content);

        assertTrue(result.errors().isEmpty(), result.errors().toString());
        assertTrue(result.warnings().isEmpty(), result.warnings().toString());
        assertNotNull(result.document());
        assertEquals("Tunnel vent shaft", result.document().title());
        assertEquals(1, result.document().steps().size());
        WalkthroughStepDocument step = result.document().steps().get(0);
        assertEquals("The fan", step.title());
        assertEquals("VentShaft::Views::systemContext", step.view());
        assertEquals(List.of("VentShaft::Parts::fan"), step.select());
    }

    @Test
    @DisplayName("GIVEN a step with only a title and a text, WHEN parsing, THEN the view is null and the selection is empty")
    public void minimalStep() {
        WalkthroughParseResult result = this.parser.parse(this.walkthrough(VERSION_1, TITLE_T, "\"steps\": [" + VALID_STEP + "]"));

        assertTrue(result.errors().isEmpty(), result.errors().toString());
        assertNotNull(result.document());
        WalkthroughStepDocument step = result.document().steps().get(0);
        assertNull(step.view());
        assertNotNull(step.select());
        assertTrue(step.select().isEmpty());
    }

    @Test
    @DisplayName("GIVEN content that is not JSON, WHEN parsing, THEN one error says it is not valid JSON")
    public void notJson() {
        this.assertSingleError(this.parser.parse("not json"), "not valid JSON");
    }

    @Test
    @DisplayName("GIVEN a JSON array, WHEN parsing, THEN one error says it must be a JSON object")
    public void notAnObject() {
        this.assertSingleError(this.parser.parse("[]"), "must be a JSON object");
    }

    @Test
    @DisplayName("GIVEN no title, WHEN parsing, THEN an error names the title")
    public void missingTitle() {
        this.assertSingleError(this.parser.parse(this.walkthrough(VERSION_1, "\"steps\": [" + VALID_STEP + "]")), "title");
    }

    @Test
    @DisplayName("GIVEN steps that is an object, WHEN parsing, THEN an error names steps and list")
    public void stepsNotAList() {
        this.assertSingleError(this.parser.parse(this.walkthrough(VERSION_1, TITLE_T, "\"steps\": {}")), "steps", "list");
    }

    @Test
    @DisplayName("GIVEN an empty list of steps, WHEN parsing, THEN an error asks for at least one step")
    public void emptySteps() {
        this.assertSingleError(this.parser.parse(this.walkthrough(VERSION_1, TITLE_T, "\"steps\": []")), "at least one step");
    }

    @Test
    @DisplayName("GIVEN a step that is a string, WHEN parsing, THEN an error names steps[0]")
    public void stepNotAnObject() {
        this.assertSingleError(this.parser.parse(this.walkthrough(VERSION_1, TITLE_T, "\"steps\": [\"x\"]")), "steps[0]");
    }

    @Test
    @DisplayName("GIVEN a second step without text, WHEN parsing, THEN an error names steps[1].text")
    public void missingStepText() {
        String steps = "\"steps\": [" + VALID_STEP + ", { \"title\": \"S2\" }]";
        this.assertSingleError(this.parser.parse(this.walkthrough(VERSION_1, TITLE_T, steps)), "steps[1].text");
    }

    @Test
    @DisplayName("GIVEN a select that is a string, WHEN parsing, THEN an error names steps[0].select and list")
    public void selectNotAList() {
        String steps = "\"steps\": [{ \"title\": \"S\", \"text\": \"x\", \"select\": \"A::b\" }]";
        this.assertSingleError(this.parser.parse(this.walkthrough(VERSION_1, TITLE_T, steps)), "steps[0].select", "list");
    }

    @Test
    @DisplayName("GIVEN version 2, WHEN parsing, THEN an error names version and 1")
    public void unsupportedVersion() {
        this.assertSingleError(this.parser.parse(this.walkthrough("\"version\": 2", TITLE_T, "\"steps\": [" + VALID_STEP + "]")), "version", "1");
    }

    @Test
    @DisplayName("GIVEN no version, WHEN parsing, THEN there is no error and a warning names version")
    public void missingVersion() {
        WalkthroughParseResult result = this.parser.parse(this.walkthrough(TITLE_T, "\"steps\": [" + VALID_STEP + "]"));

        assertTrue(result.errors().isEmpty(), result.errors().toString());
        assertNotNull(result.document());
        assertEquals(1, result.warnings().size());
        assertTrue(result.warnings().get(0).contains("version"));
    }

    @Test
    @DisplayName("GIVEN unknown fields at the top level and in a step, WHEN parsing, THEN warnings name colour and steps[0].hint")
    public void unknownFields() {
        String steps = "\"steps\": [{ \"title\": \"S\", \"text\": \"x\", \"hint\": \"x\" }]";
        WalkthroughParseResult result = this.parser.parse(this.walkthrough(VERSION_1, TITLE_T, "\"colour\": \"red\"", steps));

        assertTrue(result.errors().isEmpty(), result.errors().toString());
        assertNotNull(result.document());
        assertEquals(2, result.warnings().size());
        assertTrue(result.warnings().stream().anyMatch(warning -> warning.contains("colour")));
        assertTrue(result.warnings().stream().anyMatch(warning -> warning.contains("steps[0].hint")));
    }

    @Test
    @DisplayName("GIVEN content longer than 1,000,000 characters, WHEN parsing, THEN one error says it is too large")
    public void tooLarge() {
        this.assertSingleError(this.parser.parse(" ".repeat(1_000_001)), "too large");
    }

    @Test
    @DisplayName("GIVEN several mistakes, WHEN parsing, THEN all of them are reported")
    public void collectsAllErrors() {
        String steps = "\"steps\": [{ \"title\": \"S\" }, \"x\"]";
        WalkthroughParseResult result = this.parser.parse(this.walkthrough("\"version\": 2", steps));

        assertEquals(4, result.errors().size(), result.errors().toString());
        assertNull(result.document());
    }
}

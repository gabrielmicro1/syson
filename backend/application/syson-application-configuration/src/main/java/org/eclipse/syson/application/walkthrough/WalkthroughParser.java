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
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import org.springframework.stereotype.Service;

/**
 * Parses and validates the content of a walkthrough file.
 *
 * <p>
 * Every problem found is collected, and each message names the field concerned, so that the author can fix the file in one pass.
 * </p>
 *
 * @author micro1
 */
@Service
public class WalkthroughParser {

    private static final int MAX_CONTENT_LENGTH = 1_000_000;

    private static final int SUPPORTED_VERSION = 1;

    private static final String FIELD_PREFIX = "The field '";

    private static final String SEPARATOR = ".";

    private static final String VERSION = "version";

    private static final String TITLE = "title";

    private static final String TEXT = "text";

    private static final String VIEW = "view";

    private static final String SELECT = "select";

    private static final String STEPS = "steps";

    private static final Set<String> ROOT_FIELDS = Set.of(VERSION, TITLE, STEPS);

    private static final Set<String> STEP_FIELDS = Set.of(TITLE, TEXT, VIEW, SELECT);

    private final ObjectMapper objectMapper = new ObjectMapper();

    public WalkthroughParseResult parse(String content) {
        List<String> errors = new ArrayList<>();
        List<String> warnings = new ArrayList<>();
        WalkthroughDocument document = null;

        JsonNode root = this.readRoot(content, errors);
        if (root != null) {
            document = this.readDocument(root, errors, warnings);
        }
        if (!errors.isEmpty()) {
            document = null;
        }
        return new WalkthroughParseResult(document, errors, warnings);
    }

    private JsonNode readRoot(String content, List<String> errors) {
        JsonNode root = null;
        if (content != null && content.length() > MAX_CONTENT_LENGTH) {
            errors.add("The walkthrough file is too large (more than " + MAX_CONTENT_LENGTH + " characters).");
        } else {
            try {
                JsonNode node = this.objectMapper.readTree(Objects.toString(content, ""));
                if (node == null || node.isMissingNode()) {
                    errors.add("The walkthrough file is not valid JSON: it is empty.");
                } else if (!node.isObject()) {
                    errors.add("The walkthrough file must be a JSON object.");
                } else {
                    root = node;
                }
            } catch (JsonProcessingException exception) {
                errors.add("The walkthrough file is not valid JSON: " + exception.getOriginalMessage());
            }
        }
        return root;
    }

    private WalkthroughDocument readDocument(JsonNode root, List<String> errors, List<String> warnings) {
        this.checkVersion(root, errors, warnings);
        this.warnAboutUnknownFields(root, ROOT_FIELDS, "", warnings);
        String title = this.readRequiredText(root, TITLE, TITLE, errors);

        List<WalkthroughStepDocument> steps = new ArrayList<>();
        JsonNode stepsNode = root.get(STEPS);
        if (stepsNode == null || stepsNode.isNull() || !stepsNode.isArray()) {
            errors.add("The field 'steps' is required and must be a list of steps.");
        } else if (stepsNode.isEmpty()) {
            errors.add("The field 'steps' must contain at least one step.");
        } else {
            for (int index = 0; index < stepsNode.size(); index++) {
                WalkthroughStepDocument step = this.readStep(stepsNode.get(index), "steps[" + index + "]", errors, warnings);
                if (step != null) {
                    steps.add(step);
                }
            }
        }
        return new WalkthroughDocument(title, steps);
    }

    private void checkVersion(JsonNode root, List<String> errors, List<String> warnings) {
        JsonNode versionNode = root.get(VERSION);
        if (versionNode == null || versionNode.isNull()) {
            warnings.add("The field 'version' is missing, version " + SUPPORTED_VERSION + " is assumed.");
        } else if (!versionNode.isIntegralNumber() || versionNode.asInt() != SUPPORTED_VERSION) {
            errors.add("The field 'version' must be " + SUPPORTED_VERSION + ", the only supported version, but is " + versionNode + SEPARATOR);
        }
    }

    private WalkthroughStepDocument readStep(JsonNode stepNode, String path, List<String> errors, List<String> warnings) {
        WalkthroughStepDocument step = null;
        if (!stepNode.isObject()) {
            errors.add(FIELD_PREFIX + path + "' must be an object with a title and a text.");
        } else {
            this.warnAboutUnknownFields(stepNode, STEP_FIELDS, path + SEPARATOR, warnings);
            String title = this.readRequiredText(stepNode, TITLE, path + SEPARATOR + TITLE, errors);
            String text = this.readRequiredText(stepNode, TEXT, path + SEPARATOR + TEXT, errors);
            String view = this.readOptionalText(stepNode, VIEW, path + SEPARATOR + VIEW, errors);
            List<String> select = this.readSelect(stepNode, path + SEPARATOR + SELECT, errors);
            step = new WalkthroughStepDocument(title, text, view, select);
        }
        return step;
    }

    private List<String> readSelect(JsonNode stepNode, String path, List<String> errors) {
        List<String> select = new ArrayList<>();
        JsonNode selectNode = stepNode.get(SELECT);
        if (selectNode != null && !selectNode.isNull()) {
            if (selectNode.isArray()) {
                for (int index = 0; index < selectNode.size(); index++) {
                    JsonNode element = selectNode.get(index);
                    if (element.isTextual()) {
                        select.add(element.asText());
                    } else {
                        errors.add(FIELD_PREFIX + path + "[" + index + "]' must be a text (a qualified name).");
                    }
                }
            } else {
                errors.add(FIELD_PREFIX + path + "' must be a list of qualified names.");
            }
        }
        return select;
    }

    private String readRequiredText(JsonNode parent, String name, String path, List<String> errors) {
        String value = null;
        JsonNode node = parent.get(name);
        if (node == null || node.isNull()) {
            errors.add(FIELD_PREFIX + path + "' is required.");
        } else if (!node.isTextual()) {
            errors.add(FIELD_PREFIX + path + "' must be a text.");
        } else {
            value = node.asText();
        }
        return value;
    }

    private String readOptionalText(JsonNode parent, String name, String path, List<String> errors) {
        String value = null;
        JsonNode node = parent.get(name);
        if (node != null && !node.isNull()) {
            if (node.isTextual()) {
                value = node.asText();
            } else {
                errors.add(FIELD_PREFIX + path + "' must be a text.");
            }
        }
        return value;
    }

    private void warnAboutUnknownFields(JsonNode node, Set<String> knownFields, String prefix, List<String> warnings) {
        Iterator<Map.Entry<String, JsonNode>> fields = node.fields();
        while (fields.hasNext()) {
            String name = fields.next().getKey();
            if (!knownFields.contains(name)) {
                warnings.add(FIELD_PREFIX + prefix + name + "' is not known and is ignored.");
            }
        }
    }
}

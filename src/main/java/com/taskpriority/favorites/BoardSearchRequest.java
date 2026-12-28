package com.taskpriority.favorites;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.taskpriority.model.Status;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/** Only accept criteria understood by the board. The client builds the destination from these fields. */
record BoardSearchRequest(String label, Map<String, String> filters) {
    static BoardSearchRequest parse(ObjectNode body) {
        if (body == null || body.size() != 2 || !body.path("label").isTextual()
                || !(body.get("filters") instanceof ObjectNode criteria)) {
            throw new IllegalArgumentException("Specify a name and board filters");
        }
        String label = body.get("label").textValue().strip();
        if (!validText(label, 80)) {
            throw new IllegalArgumentException("Use a search name of 1 to 80 characters");
        }
        Map<String, String> filters = new HashMap<>();
        criteria.properties().forEach(entry -> {
            String key = entry.getKey();
            String value = entry.getValue().textValue();
            if (value == null || !validFilter(key, value)) {
                throw new IllegalArgumentException("Invalid board search filters");
            }
            filters.put(key, value);
        });
        if (filters.isEmpty() || filters.keySet().equals(Set.of("board"))) {
            throw new IllegalArgumentException("Choose a filter before saving a search");
        }
        return new BoardSearchRequest(label, Map.copyOf(filters));
    }

    private static boolean validText(String value, int max) {
        return !value.isBlank() && value.length() <= max && value.chars().noneMatch(Character::isISOControl);
    }

    private static boolean validFilter(String key, String value) {
        return switch (key) {
            case "board", "sprint" -> validId(value);
            case "project" -> "none".equals(value) || validId(value);
            case "priority" -> Set.of("important", "unflagged").contains(value);
            case "status" -> java.util.Arrays.stream(Status.values()).anyMatch(s -> s.name().equals(value));
            case "focus" -> Set.of("work", "training").contains(value);
            case "group" -> Set.of("PROJECT", "PRIORITY", "EPIC", "CATEGORY").contains(value);
            case "tag", "q" -> validText(value, Favorite.MAX_QUERY_LENGTH);
            default -> false;
        };
    }

    private static boolean validId(String value) {
        return value.matches("[1-9][0-9]{0,15}") && Long.parseLong(value) <= 9_007_199_254_740_991L;
    }

    Long id(String field) {
        String value = filters.get(field);
        return value == null || "none".equals(value) ? null : Long.valueOf(value);
    }
}

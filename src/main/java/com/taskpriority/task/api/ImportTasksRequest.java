package com.taskpriority.task.api;

import com.fasterxml.jackson.annotation.JsonAnySetter;
import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.databind.JsonNode;
import com.taskpriority.model.Area;
import com.taskpriority.model.Effort;
import com.taskpriority.model.Status;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Set;
import java.util.function.Function;

public record ImportTasksRequest(@NotEmpty List<@NotNull @Valid Row> tasks) {
    @JsonAnySetter
    public void unsupported(String name, JsonNode ignored) {
        throw new InvalidField("Unsupported import field: " + name);
    }

    public record Row(@NotBlank @Size(max = 255) String title, String description, LocalDate dueDate,
                      Status status, boolean important, Area area, Effort effort) {
        private static final Set<String> FIELDS = Set.of(
                "title", "description", "dueDate", "status", "important", "area", "effort");

        // Reject unknown fields and scalar coercion locally. In particular, a numeric status must
        // never be treated as an enum ordinal, or a string such as "false" as a Boolean.
        @JsonCreator(mode = JsonCreator.Mode.DELEGATING)
        public static Row fromJson(JsonNode input) {
            if (!input.isObject()) throw new InvalidField("Each task must be an object");
            input.properties().forEach(entry -> {
                String key = entry.getKey();
                JsonNode value = entry.getValue();
                if (!FIELDS.contains(key)) throw new InvalidField("Unsupported task field: " + key);
                if (value.isNull()) return;
                if ("important".equals(key)) {
                    if (!value.isBoolean()) throw new InvalidField("important must be a boolean");
                } else if (!value.isTextual()) {
                    throw new InvalidField(key + " must be a string");
                }
            });
            return new Row(input.path("title").textValue(), input.path("description").textValue(),
                    optional(input, "dueDate", LocalDate::parse), optional(input, "status", Status::valueOf),
                    input.path("important").asBoolean(false), optional(input, "area", Area::valueOf),
                    optional(input, "effort", Effort::valueOf));
        }

        private static <T> T optional(JsonNode row, String field, Function<String, T> parse) {
            String text = row.path(field).textValue();
            try {
                return text == null ? null : parse.apply(text);
            } catch (IllegalArgumentException | DateTimeParseException ex) {
                throw new InvalidField("Invalid " + field);
            }
        }
    }

    static final class InvalidField extends IllegalArgumentException {
        InvalidField(String message) { super(message); }
    }
}

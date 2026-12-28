package com.taskpriority.board;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.io.IOException;
import java.util.List;

public record BoardViewRequest(
        @NotBlank @Size(max = 80) String name,
        @NotNull List<@NotNull @Positive Long> projectIds,
        @NotNull @Size(min = 1, max = 7) List<@NotNull @Valid Column> columns
) {
    public record Column(
            @NotBlank @Size(max = 40) String name,
            @NotBlank String status,
            @Min(1) @Max(9999) @JsonDeserialize(using = WipLimitDeserializer.class) Integer wipLimit,
            @Size(max = 6) List<@NotBlank String> additionalStatuses
    ) {
        public Column(String name, String status, Integer wipLimit) { this(name, status, wipLimit, List.of()); }
        public Column(String name, String status) { this(name, status, null); }
    }

    // Jackson otherwise silently truncates a fractional limit such as 1.9 to 1.
    public static final class WipLimitDeserializer extends JsonDeserializer<Integer> {
        @Override
        public Integer deserialize(JsonParser parser, DeserializationContext context) throws IOException {
            if (!parser.isExpectedNumberIntToken()) {
                return context.reportInputMismatch(Integer.class, "wipLimit must be an integer or null");
            }
            return parser.getIntValue();
        }
    }
}

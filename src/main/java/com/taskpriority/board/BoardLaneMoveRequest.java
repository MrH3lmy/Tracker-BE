package com.taskpriority.board;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;

public record BoardLaneMoveRequest(
        @Positive Long boardId,
        @NotNull @Positive Long boardColumnId,
        @NotNull @PositiveOrZero Integer position,
        String lane,
        String value
) {
    public Long projectId() {
        if (value == null) return null;
        try {
            long id = Long.parseLong(value);
            if (id > 0) return id;
        } catch (NumberFormatException ignored) {
            // A numeric overflow is also an invalid project id.
        }
        throw new IllegalArgumentException("PROJECT requires a positive project id or null");
    }

    public boolean important() {
        if ("important".equals(value)) return true;
        if ("unflagged".equals(value)) return false;
        throw new IllegalArgumentException("PRIORITY requires important or unflagged");
    }

    public String label() {
        if (value == null || value.isBlank()) return null;
        String label = value.strip();
        if (label.length() > 80) throw new IllegalArgumentException("Lane names must be at most 80 characters");
        return label;
    }
}

package com.taskpriority.board;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.util.List;

public record BoardViewRequest(
        @NotBlank @Size(max = 80) String name,
        @NotNull List<@NotNull @Positive Long> projectIds,
        @NotNull List<@NotNull @Valid Column> columns
) {
    public record Column(@NotBlank @Size(max = 40) String name, @NotBlank String status) {}
}

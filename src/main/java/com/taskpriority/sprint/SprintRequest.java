package com.taskpriority.sprint;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

public record SprintRequest(@NotBlank @Size(max = 80) String name,
                            @NotNull LocalDate startDate, @NotNull LocalDate endDate) {}

package com.taskpriority.sprint;

import java.time.LocalDate;
import java.util.List;

public record SprintResponse(Long id, String name, LocalDate startDate, LocalDate endDate, Sprint.State state,
                             List<Long> taskIds, List<Long> completedTaskIds, List<Long> cancelledTaskIds,
                             List<Long> carriedTaskIds, long focusMinutes) {
    static SprintResponse from(Sprint sprint, SprintReport report) {
        return new SprintResponse(sprint.id, sprint.name, sprint.startDate, sprint.endDate, sprint.state,
                report.taskIds(), report.completedTaskIds(), report.cancelledTaskIds(),
                report.carriedTaskIds(), report.focusMinutes());
    }
}

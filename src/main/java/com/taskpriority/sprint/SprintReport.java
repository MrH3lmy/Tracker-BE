package com.taskpriority.sprint;

import java.util.List;

/** Frozen on close, including IDs of tasks that might later be deleted or reopened. */
public record SprintReport(List<Long> taskIds, List<Long> completedTaskIds, List<Long> cancelledTaskIds,
                           List<Long> carriedTaskIds, long focusMinutes) {
    public SprintReport {
        taskIds = List.copyOf(taskIds);
        completedTaskIds = List.copyOf(completedTaskIds);
        cancelledTaskIds = List.copyOf(cancelledTaskIds);
        carriedTaskIds = List.copyOf(carriedTaskIds);
    }
}

package com.taskpriority.board;

import com.taskpriority.common.exception.ResourceNotFoundException;
import com.taskpriority.model.SavedBoardView;
import com.taskpriority.model.Status;
import com.taskpriority.model.Task;
import com.taskpriority.repository.TaskRepository;

import java.util.List;

/** Evaluates the full saved scopes, independent of the client's visible cards or selected view. */
public record BoardMovePolicy(List<SavedBoardView> views, TaskRepository tasks) {
    /** Creation, full task updates and recurring completion can all change a column's count. */
    public void checkStatusChange(Task task, Status previousStatus) {
        check(null, task, previousStatus, task.getStatus(), task.getProjectId());
    }

    public void checkMove(Long boardId, Task task, Status targetStatus, Long targetProjectId) {
        check(boardId, task, task.getStatus(), targetStatus, targetProjectId);
    }

    private void check(Long boardId, Task task, Status previousStatus, Status targetStatus, Long targetProjectId) {
        if (boardId != null) {
            SavedBoardView selected = views.stream().filter(view -> boardId.equals(view.getId())).findFirst()
                    .orElseThrow(() -> new ResourceNotFoundException("Board with id " + boardId + " not found"));
            if (!includes(selected, task.getProjectId()) || !includes(selected, targetProjectId)) {
                throw new IllegalArgumentException("Both the current and destination project must be on this board");
            }
        }

        List<TaskRepository.ProjectTotal> totals = null;
        for (SavedBoardView view : views) {
            if (!includes(view, targetProjectId)) continue;
            // Even a board already over its limit permits reordering or a lane change within that scope.
            if (previousStatus == targetStatus && includes(view, task.getProjectId())) continue;
            for (SavedBoardView.DisplayColumn column : view.getLayout().columns()) {
                if (column.status() != targetStatus || column.wipLimit() == null) continue;
                if (totals == null) {
                    totals = tasks.columnTotalsExcluding(task.getUserId(), targetStatus, task.getId());
                }
                long used = totals.stream().filter(total -> includes(view, total.getProjectId()))
                        .mapToLong(TaskRepository.ProjectTotal::getQuantity).sum();
                if (used >= column.wipLimit()) {
                    throw new IllegalArgumentException("WIP limit reached for \"" + column.name()
                            + "\" on \"" + view.getName() + "\" (" + column.wipLimit() + "). Move a task out first.");
                }
            }
        }
    }

    private static boolean includes(SavedBoardView view, Long projectId) {
        List<Long> ids = view.getLayout().projectIds();
        return ids.isEmpty() || (projectId != null && ids.contains(projectId));
    }
}

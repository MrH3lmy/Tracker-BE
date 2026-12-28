package com.taskpriority.board;

import com.taskpriority.common.exception.ResourceNotFoundException;
import com.taskpriority.model.SavedBoardView;
import com.taskpriority.model.Status;
import com.taskpriority.model.Task;
import com.taskpriority.repository.BoardColumnRepository;
import com.taskpriority.repository.TaskRepository;

import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

/** Evaluates the full saved scopes, independent of the client's visible cards or selected view. */
public record BoardMovePolicy(List<SavedBoardView> views, TaskRepository tasks) {
    /** Hold the same locks through the write for moves, ordinary creates and bulk imports. */
    public static BoardMovePolicy forUpdate(Long userId, BoardColumnRepository columns, TaskRepository tasks) {
        List<SavedBoardView> views = columns.lockLayoutsForMove(userId);
        if (views.isEmpty()) columns.findFirstByUserIdOrderByIdAsc(userId);
        return new BoardMovePolicy(views, tasks);
    }

    /** The import formats have no project field. Check all valid rows together before inserting any of them. */
    public void checkUnassignedImport(Long userId, Map<Status, Long> additions) {
        additions.forEach((status, count) -> checkCapacity(userId, null, status, count,
                view -> includes(view, null), "No tasks were imported. Free up space or reduce the batch."));
    }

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

        // Even a board already over its limit permits reordering or a lane change within that scope.
        checkCapacity(task.getUserId(), task.getId(), targetStatus, 1,
                view -> includes(view, targetProjectId)
                        && (previousStatus != targetStatus || !includes(view, task.getProjectId())),
                "Move a task out first.");
    }

    private void checkCapacity(Long userId, Long taskId, Status targetStatus, long additions,
                               Predicate<SavedBoardView> increasesScope, String guidance) {
        List<TaskRepository.ProjectTotal> totals = null;
        for (SavedBoardView view : views) {
            if (!increasesScope.test(view)) continue;
            for (SavedBoardView.DisplayColumn column : view.getLayout().columns()) {
                if (column.status() != targetStatus || column.wipLimit() == null) continue;
                if (totals == null) {
                    totals = tasks.columnTotalsExcluding(userId, targetStatus, taskId);
                }
                long used = totals.stream().filter(total -> includes(view, total.getProjectId()))
                        .mapToLong(TaskRepository.ProjectTotal::getQuantity).sum();
                if (used + additions > column.wipLimit()) {
                    throw new IllegalArgumentException("WIP limit reached for \"" + column.name()
                            + "\" on \"" + view.getName() + "\" (" + column.wipLimit() + "). " + guidance);
                }
            }
        }
    }

    private static boolean includes(SavedBoardView view, Long projectId) {
        List<Long> ids = view.getLayout().projectIds();
        return ids.isEmpty() || (projectId != null && ids.contains(projectId));
    }
}

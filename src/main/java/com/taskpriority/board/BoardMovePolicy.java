package com.taskpriority.board;

import com.taskpriority.common.exception.ResourceNotFoundException;
import com.taskpriority.model.SavedBoardView;
import com.taskpriority.model.Status;
import com.taskpriority.model.Task;
import com.taskpriority.repository.BoardColumnRepository;
import com.taskpriority.repository.TaskRepository;

import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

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
        checkCapacity(userId, null, null, null, additions, "No tasks were imported. Free up space or reduce the batch.");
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

        checkCapacity(task.getUserId(), task, previousStatus, targetProjectId, Map.of(targetStatus, 1L),
                "Move a task out first.");
    }

    private void checkCapacity(Long userId, Task task, Status previousStatus, Long targetProjectId,
                               Map<Status, Long> additions, String guidance) {
        Long taskId = task == null ? null : task.getId();
        // Overlapping boards can group statuses differently. Query each affected status at most once.
        Map<Status, List<TaskRepository.ProjectTotal>> totals = new EnumMap<>(Status.class);
        for (SavedBoardView view : views) {
            if (!includes(view, targetProjectId)) continue;
            for (SavedBoardView.DisplayColumn column : view.getLayout().columns()) {
                if (column.wipLimit() == null) continue;
                Set<Status> statuses = column.statuses();
                // Reordering, reassignment within the scope and changing between grouped
                // statuses do not consume a new slot, even if the column is already full.
                if (task != null && statuses.contains(previousStatus) && includes(view, task.getProjectId())) continue;
                long incoming = statuses.stream().mapToLong(status -> additions.getOrDefault(status, 0L)).sum();
                if (incoming == 0) continue;
                long used = statuses.stream()
                        .flatMap(status -> totals.computeIfAbsent(status,
                                key -> tasks.columnTotalsExcluding(userId, key, taskId)).stream())
                        .filter(total -> includes(view, total.getProjectId()))
                        .mapToLong(TaskRepository.ProjectTotal::getQuantity).sum();
                if (used + incoming > column.wipLimit()) {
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

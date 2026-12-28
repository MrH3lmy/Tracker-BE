package com.taskpriority.service;

import com.taskpriority.auth.CurrentUserService;
import com.taskpriority.board.BoardLaneMoveRequest;
import com.taskpriority.board.BoardLaneResponse;
import com.taskpriority.board.BoardMovePolicy;
import com.taskpriority.common.exception.ResourceNotFoundException;
import com.taskpriority.model.*;
import com.taskpriority.project.ProjectActivityService;
import com.taskpriority.repository.BoardColumnRepository;
import com.taskpriority.repository.ProjectRepository;
import com.taskpriority.repository.TaskDependencyRepository;
import com.taskpriority.repository.TaskRepository;
import com.taskpriority.repository.TaskSpecifications;
import com.taskpriority.repository.UserRepository;
import com.taskpriority.task.api.DependencyRequest;
import com.taskpriority.task.api.TaskApiMapper;
import com.taskpriority.task.api.UpdateTaskRequest;
import com.taskpriority.task.application.RecurrenceService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

@Service
public class TaskService {
    private static final int POSITION_STEP = BoardColumn.TASK_POSITION_STEP;

    private final TaskRepository taskRepository;
    private final TaskDependencyRepository taskDependencyRepository;
    private final BoardColumnRepository boardColumnRepository;
    private final ProjectRepository projectRepository;
    private final UserRepository userRepository;
    private final PriorityEngine priorityEngine;
    private final RecurrenceService recurrenceService;
    private final TaskApiMapper taskApiMapper;
    private final CurrentUserService currentUserService;
    private final ProjectActivityService activityService;
    private final TaskReadinessService taskReadinessService;

    public TaskService(TaskRepository taskRepository, TaskDependencyRepository taskDependencyRepository, BoardColumnRepository boardColumnRepository, ProjectRepository projectRepository, UserRepository userRepository, PriorityEngine priorityEngine, RecurrenceService recurrenceService, TaskApiMapper taskApiMapper, CurrentUserService currentUserService, ProjectActivityService activityService, TaskReadinessService taskReadinessService) {
        this.taskRepository = taskRepository;
        this.taskDependencyRepository = taskDependencyRepository;
        this.boardColumnRepository = boardColumnRepository;
        this.projectRepository = projectRepository;
        this.userRepository = userRepository;
        this.priorityEngine = priorityEngine;
        this.recurrenceService = recurrenceService;
        this.taskApiMapper = taskApiMapper;
        this.currentUserService = currentUserService;
        this.activityService = activityService;
        this.taskReadinessService = taskReadinessService;
    }

    /**
     * Loads a task by id, scoped to the authenticated user, so that another user's task id
     * never resolves to a real entity (returns a generic 404 instead of leaking existence).
     */
    private Task requireOwnedTask(Long id) {
        Long userId = currentUserService.requireUserId();
        return taskRepository.findByUserIdAndId(userId, id)
                .orElseThrow(() -> new ResourceNotFoundException("Task with id " + id + " not found"));
    }

    @Transactional
    public Task save(Task task) {
        Long userId = currentUserService.requireUserId();
        boolean isCreate = task.getId() == null;
        if (isCreate) {
            task.setUserId(userId);
            lockBoardForMove(userId).checkStatusChange(task, null);
        }
        validateParentTask(task);
        if (task.getStatus() == Status.DONE) {
            validateCanComplete(task);
        }
        recurrenceService.applyRecurrenceDefaults(task);
        alignBoardColumn(task);
        // Older imports share position zero and are ordered by ID. Editing a title must
        // keep that order until an explicit board move renumbers the destination.
        if (task.getPosition() < 0 || (isCreate && task.getPosition() == 0)) {
            task.setPosition(nextPosition(task.getBoardColumnId(), task.getStatus()));
        }
        computeDerivedFields(task);
        Task saved = taskRepository.save(task);
        computeDerivedFields(saved);
        if (isCreate && saved.getProjectId() != null) {
            activityService.record(saved.getProjectId(), ActivityEventType.TASK_CREATED, ActivityEntityType.TASK,
                    saved.getId(), "Created task: " + saved.getTitle(), null);
        }
        return saved;
    }

    @Transactional
    public Task updateTask(Long id, UpdateTaskRequest request) {
        Long userId = currentUserService.requireUserId();
        BoardMovePolicy policy = lockBoardForMove(userId);
        Task existing = lockOwnedTask(userId, id);
        Status previousStatus = existing.getStatus();
        taskApiMapper.applyUpdateRequest(existing, request);
        policy.checkStatusChange(existing, previousStatus);
        Task saved = save(existing);
        if (request.dependencyIds() != null) {
            replaceDependencies(saved.getId(), request.dependencyIds());
            computeDerivedFields(saved);
        }
        if (saved.getProjectId() != null) {
            activityService.record(saved.getProjectId(), ActivityEventType.TASK_UPDATED, ActivityEntityType.TASK,
                    saved.getId(), "Updated task: " + saved.getTitle(), null);
        }
        return saved;
    }

    @Transactional(readOnly = true)
    public List<Task> findAll() {
        Long userId = currentUserService.requireUserId();
        List<Task> tasks = taskRepository.findByUserId(userId);
        computeDerivedFieldsBatch(tasks);
        return tasks;
    }

    @Transactional(readOnly = true)
    public Page<Task> findPage(
            Collection<Status> statuses,
            Long projectId,
            Long boardColumnId,
            Area area,
            RiskLevel riskLevel,
            LocalDate dueDateFrom,
            LocalDate dueDateTo,
            String search,
            Pageable pageable
    ) {
        Long userId = currentUserService.requireUserId();
        Specification<Task> spec = TaskSpecifications.matching(
                userId, statuses, projectId, boardColumnId, area, riskLevel, dueDateFrom, dueDateTo, search);
        Page<Task> page = taskRepository.findAll(spec, pageable);
        computeDerivedFieldsBatch(page.getContent());
        return page;
    }

    @Transactional(readOnly = true)
    public Page<Task> findArchivePage(Pageable pageable) {
        return findPage(List.of(Status.DONE, Status.CANCELLED), null, null, null, null, null, null, null, pageable);
    }

    @Transactional(readOnly = true)
    public Task findById(Long id) {
        Task task = requireOwnedTask(id);
        computeDerivedFields(task);
        return task;
    }

    @Transactional(readOnly = true)
    public List<Task> findSubtasks(Long parentTaskId) {
        requireOwnedTask(parentTaskId);
        Long userId = currentUserService.requireUserId();
        List<Task> subtasks = taskRepository.findByUserIdAndParentTaskIdOrderByPositionAscIdAsc(userId, parentTaskId);
        computeDerivedFieldsBatch(subtasks);
        return subtasks;
    }

    @Transactional
    public Task createSubtask(Long parentTaskId, Task subtask) {
        requireOwnedTask(parentTaskId);
        subtask.setParentTaskId(parentTaskId);
        return save(subtask);
    }

    @Transactional
    public Task updateParent(Long id, Long parentTaskId) {
        Task task = requireOwnedTask(id);
        task.setParentTaskId(parentTaskId);
        return save(task);
    }

    @Transactional
    public Task updateProject(Long id, Long projectId) {
        Long userId = currentUserService.requireUserId();
        BoardMovePolicy policy = lockBoardForMove(userId);
        Task task = lockOwnedTask(userId, id);
        validateProjectChange(userId, task, projectId);
        policy.checkMove(null, task, task.getStatus(), projectId);
        task.setProjectId(projectId);
        return save(task);
    }

    private BoardMovePolicy lockBoardForMove(Long userId) {
        return BoardMovePolicy.forUpdate(userId, boardColumnRepository, taskRepository);
    }

    private Task lockOwnedTask(Long userId, Long id) {
        return taskRepository.findByUserIdAndIdForUpdate(userId, id)
                .orElseThrow(() -> new ResourceNotFoundException("Task with id " + id + " not found"));
    }

    private void validateProjectChange(Long userId, Task task, Long projectId) {
        if (projectId != null && !projectRepository.existsByUserIdAndId(userId, projectId)) {
            throw new ResourceNotFoundException("Project with id " + projectId + " not found");
        }
        if (!Objects.equals(task.getProjectId(), projectId) && taskDependencyRepository.hasTaskLinks(userId, task.getId())) {
            throw new IllegalArgumentException("Remove task dependencies before moving it to another project");
        }
    }

    @Transactional
    public Task updateDueDate(Long id, LocalDate dueDate) {
        Task task = requireOwnedTask(id);
        task.setDueDate(dueDate);
        return save(task);
    }

    @Transactional
    public void delete(Long id) {
        Long userId = currentUserService.requireUserId();
        if (taskRepository.deleteByUserIdAndId(userId, id) == 0) {
            throw new ResourceNotFoundException("Task with id " + id + " not found");
        }
    }

    /**
     * Adds a dependency edge while enforcing ownership, project boundaries and the BLOCKS DAG.
     * Endpoint task rows are locked in ascending id order to stabilize their state. The cycle
     * invariant itself is protected by a graph-scope lock: project row for project tasks, user row
     * for project-less tasks. This covers concurrent cycle-closing writes even when their endpoints
     * are disjoint. RELATED edges are informational and excluded from DAG reachability.
     */
    @Transactional
    public Task addDependency(Long id, DependencyRequest request) {
        Long userId = currentUserService.requireUserId();
        // Do not cache task state before acquiring the endpoint locks. A parallel lane move
        // could otherwise leave us comparing the previous project from the persistence context.
        if (!taskRepository.existsByUserIdAndId(userId, id)) {
            throw new ResourceNotFoundException("Task with id " + id + " not found");
        }
        Long blocksTaskId = request.blocksTaskId();
        if (id.equals(blocksTaskId)) {
            throw new IllegalArgumentException("A task cannot depend on itself");
        }
        if (!taskRepository.existsByUserIdAndId(userId, blocksTaskId)) {
            throw new ResourceNotFoundException("Task with id " + blocksTaskId + " not found");
        }

        Long lowerId = Math.min(id, blocksTaskId);
        Long higherId = Math.max(id, blocksTaskId);
        Task lower = lockOwnedTask(userId, lowerId);
        Task higher = lockOwnedTask(userId, higherId);
        Task task = id.equals(lowerId) ? lower : higher;
        Task blocksTask = blocksTaskId.equals(lowerId) ? lower : higher;

        if (!Objects.equals(task.getProjectId(), blocksTask.getProjectId())) {
            throw new IllegalArgumentException("A task cannot depend on a task from a different project");
        }

        lockDependencyGraphScope(userId, task.getProjectId());

        if (taskDependencyRepository.existsByUserIdAndTaskIdAndBlocksTaskId(userId, task.getId(), blocksTask.getId())) {
            computeDerivedFields(task);
            return task;
        }

        TaskDependencyType dependencyType = request.dependencyType() == null
                ? TaskDependencyType.BLOCKS
                : request.dependencyType();
        if (dependencyType == TaskDependencyType.BLOCKS
                && taskDependencyRepository.existsDependencyPath(userId, blocksTask.getId(), task.getId())) {
            throw new IllegalArgumentException("This dependency would create a cycle");
        }

        TaskDependency dependency = new TaskDependency();
        dependency.setUserId(userId);
        dependency.setTask(task);
        dependency.setBlocksTask(blocksTask);
        dependency.setDependencyType(dependencyType);
        taskDependencyRepository.save(dependency);

        computeDerivedFields(task);
        return task;
    }

    private void lockDependencyGraphScope(Long userId, Long projectId) {
        if (projectId == null) {
            userRepository.findByIdForUpdate(userId)
                    .orElseThrow(() -> new ResourceNotFoundException("User not found"));
            return;
        }
        projectRepository.findByUserIdAndIdForUpdate(userId, projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project with id " + projectId + " not found"));
    }

    @Transactional
    public Task removeDependency(Long id, Long blocksTaskId) {
        Long userId = currentUserService.requireUserId();
        Task task = requireOwnedTask(id);
        taskDependencyRepository.deleteByUserIdAndTaskIdAndBlocksTaskId(userId, id, blocksTaskId);
        computeDerivedFields(task);
        return task;
    }

    @Transactional
    public Task replaceDependencies(Long id, List<Long> dependencyIds) {
        Long userId = currentUserService.requireUserId();
        Task task = requireOwnedTask(id);
        for (TaskDependency existing : taskDependencyRepository.findByUserIdAndTaskId(userId, id)) {
            taskDependencyRepository.delete(existing);
        }
        for (Long blocksTaskId : dependencyIds.stream().distinct().toList()) {
            addDependency(id, new DependencyRequest(blocksTaskId, TaskDependencyType.BLOCKS));
        }
        computeDerivedFields(task);
        return task;
    }

    @Transactional
    public Task markComplete(Long id) {
        Long userId = currentUserService.requireUserId();
        BoardMovePolicy policy = lockBoardForMove(userId);
        Task t = lockOwnedTask(userId, id);
        Status fromStatus = t.getStatus();
        LocalDateTime completionTimestamp = LocalDateTime.now();
        t.setStatus(Status.DONE);
        t.setCompletedDate(completionTimestamp);
        recurrenceService.completeRecurringTask(t, completionTimestamp.toLocalDate());
        policy.checkStatusChange(t, fromStatus);
        Task saved = save(t);
        if (saved.getProjectId() != null) {
            activityService.record(saved.getProjectId(), ActivityEventType.TASK_COMPLETED, ActivityEntityType.TASK,
                    saved.getId(), "Completed task: " + saved.getTitle(),
                    Map.of("fromStatus", fromStatus.name(), "toStatus", Status.DONE.name()));
        }
        return saved;
    }

    @Transactional
    public Task updateStatus(Long id, Status status) {
        return moveTask(id, status, null, null);
    }

    @Transactional(readOnly = true)
    public List<BoardLaneResponse> boardLanes() {
        return taskRepository.findBoardLanes(currentUserService.requireUserId());
    }

    @Transactional
    public Task moveOnBoard(Long id, BoardLaneMoveRequest request) {
        return moveTask(id, null, request.boardColumnId(), request.position(), request);
    }

    @Transactional
    public Task moveTask(Long id, Status targetStatus, Long targetBoardColumnId, Integer targetPosition) {
        return moveTask(id, targetStatus, targetBoardColumnId, targetPosition, null);
    }

    private Task moveTask(Long id, Status targetStatus, Long targetBoardColumnId, Integer targetPosition,
                          BoardLaneMoveRequest request) {
        Long userId = currentUserService.requireUserId();
        BoardMovePolicy policy = lockBoardForMove(userId);
        Task task = lockOwnedTask(userId, id);

        Status resolvedStatus = targetStatus;
        Long resolvedColumnId = targetBoardColumnId;
        if (resolvedColumnId != null) {
            Long columnId = resolvedColumnId;
            BoardColumn column = boardColumnRepository.findByUserIdAndId(userId, columnId)
                    .orElseThrow(() -> new ResourceNotFoundException("Board column with id " + columnId + " not found"));
            if (column.getStatus() != null) {
                resolvedStatus = column.getStatus();
            }
        } else if (resolvedStatus != null) {
            resolvedColumnId = boardColumnRepository.findFirstByUserIdAndStatusOrderByPositionAsc(userId, resolvedStatus)
                    .map(BoardColumn::getId)
                    .orElse(null);
        }

        Long projectId = task.getProjectId();
        if (request != null && "PROJECT".equals(request.lane())) {
            projectId = request.projectId();
            validateProjectChange(userId, task, projectId);
        }
        policy.checkMove(request == null ? null : request.boardId(), task,
                resolvedStatus == null ? task.getStatus() : resolvedStatus, projectId);
        if (request != null) {
            switch (request.lane()) {
                case null -> {
                    if (request.value() != null) throw new IllegalArgumentException("A lane value requires a lane");
                }
                case "PROJECT" -> task.setProjectId(projectId);
                case "PRIORITY" -> task.setImportant(request.important());
                case "EPIC" -> task.setBoardEpic(request.label());
                case "CATEGORY" -> task.setBoardCategory(request.label());
                default -> throw new IllegalArgumentException("Unknown board lane");
            }
        }

        if (resolvedStatus != null) {
            if (resolvedStatus == Status.DONE) {
                validateCanComplete(task);
            }
            task.setStatus(resolvedStatus);
            if (resolvedStatus == Status.DONE && task.getCompletedDate() == null) {
                task.setCompletedDate(LocalDateTime.now());
            } else if (resolvedStatus != Status.DONE) {
                task.setCompletedDate(null);
            }
        }
        task.setBoardColumnId(resolvedColumnId);

        List<Task> columnTasks = tasksForColumn(resolvedColumnId, task.getStatus()).stream()
                .filter(existing -> !existing.getId().equals(task.getId()))
                .collect(Collectors.toCollection(java.util.ArrayList::new));
        int insertionIndex = Math.max(0, Math.min(targetPosition == null ? columnTasks.size() : targetPosition, columnTasks.size()));
        columnTasks.add(insertionIndex, task);
        renumber(columnTasks);

        Task saved = taskRepository.save(task);
        computeDerivedFields(saved);
        return saved;
    }

    @Transactional(readOnly = true)
    public List<Task> getArchive() {
        Long userId = currentUserService.requireUserId();
        List<Task> archived = taskRepository.findByUserId(userId).stream().filter(t -> t.getStatus()==Status.DONE||t.getStatus()==Status.CANCELLED).toList();
        computeDerivedFieldsBatch(archived);
        return archived;
    }

    @Transactional(readOnly = true)
    public Map<PriorityCategory, List<Task>> getMatrixView() {
        Long userId = currentUserService.requireUserId();
        List<Task> active = taskRepository.findByUserId(userId).stream()
                .filter(t -> t.getStatus()!=Status.DONE && t.getStatus()!=Status.CANCELLED)
                .filter(t -> Area.WORK_AREAS.contains(t.getArea()))
                .toList();
        computeDerivedFieldsBatch(active);
        return active.stream().collect(Collectors.groupingBy(Task::getPriorityCategory));
    }

    private void validateParentTask(Task task) {
        Long parentTaskId = task.getParentTaskId();
        if (parentTaskId == null) {
            return;
        }
        if (task.getId() != null && task.getId().equals(parentTaskId)) {
            throw new IllegalArgumentException("A task cannot be its own parent");
        }
        Long userId = currentUserService.requireUserId();
        Task parent = taskRepository.findByUserIdAndId(userId, parentTaskId)
                .orElseThrow(() -> new ResourceNotFoundException("Parent task with id " + parentTaskId + " not found"));
        while (parent.getParentTaskId() != null) {
            if (task.getId() != null && task.getId().equals(parent.getParentTaskId())) {
                throw new IllegalArgumentException("Parent assignment would create a cycle");
            }
            Long ancestorId = parent.getParentTaskId();
            parent = taskRepository.findByUserIdAndId(userId, ancestorId)
                    .orElseThrow(() -> new ResourceNotFoundException("Parent task with id " + ancestorId + " not found"));
        }
    }

    private void validateCanComplete(Task task) {
        if (task.getId() == null) {
            return;
        }
        Long userId = currentUserService.requireUserId();
        if (taskRepository.existsByUserIdAndParentTaskIdAndStatusNotIn(userId, task.getId(), List.of(Status.DONE, Status.CANCELLED))) {
            throw new IllegalArgumentException("Complete or cancel all subtasks before completing the parent task");
        }
    }

    private void alignBoardColumn(Task task) {
        if (task.getStatus() == null) {
            return;
        }
        Long userId = currentUserService.requireUserId();
        if (task.getBoardColumnId() == null) {
            boardColumnRepository.findFirstByUserIdAndStatusOrderByPositionAsc(userId, task.getStatus())
                    .map(BoardColumn::getId)
                    .ifPresent(task::setBoardColumnId);
            return;
        }
        boardColumnRepository.findByUserIdAndId(userId, task.getBoardColumnId())
                .filter(column -> column.getStatus() == task.getStatus())
                .or(() -> boardColumnRepository.findFirstByUserIdAndStatusOrderByPositionAsc(userId, task.getStatus()))
                .map(BoardColumn::getId)
                .ifPresent(task::setBoardColumnId);
    }

    private int nextPosition(Long boardColumnId, Status status) {
        List<Task> tasks = tasksForColumn(boardColumnId, status);
        return tasks.isEmpty() ? POSITION_STEP : tasks.get(tasks.size() - 1).getPosition() + POSITION_STEP;
    }

    private List<Task> tasksForColumn(Long boardColumnId, Status status) {
        Long userId = currentUserService.requireUserId();
        if (boardColumnId != null) {
            return taskRepository.findTasksForBoardColumn(userId, boardColumnId, status);
        }
        return taskRepository.findByUserIdAndStatusOrderByPositionAscIdAsc(userId, status);
    }

    private void renumber(List<Task> tasks) {
        for (int i = 0; i < tasks.size(); i++) {
            tasks.get(i).setPosition((i + 1) * POSITION_STEP);
        }
    }

    public void computeDerivedFields(Task task) {
        if (task.getId() != null) {
            Long userId = currentUserService.requireUserId();
            task.setDependencyIds(taskDependencyRepository.findByUserIdAndTaskId(userId, task.getId()).stream()
                    .map(dependency -> dependency.getBlocksTask().getId())
                    .toList());
            task.setBlockingTaskIds(taskDependencyRepository.findByUserIdAndBlocksTaskId(userId, task.getId()).stream()
                    .map(dependency -> dependency.getTask().getId())
                    .toList());
            List<Task> subtasks = taskRepository.findByUserIdAndParentTaskIdOrderByPositionAscIdAsc(userId, task.getId());
            task.setSubtaskIds(subtasks.stream().map(Task::getId).toList());
            task.setSubtaskCount(subtasks.size());
            task.setCompletedSubtaskCount((int) subtasks.stream().filter(subtask -> subtask.getStatus() == Status.DONE || subtask.getStatus() == Status.CANCELLED).count());
            applyReadiness(task, taskReadinessService.computeForTask(userId, task));
        }
        applyPriority(task);
    }

    public void computeDerivedFieldsBatch(List<Task> tasks) {
        if (tasks.isEmpty()) {
            return;
        }
        Long userId = currentUserService.requireUserId();
        List<Long> ids = tasks.stream().map(Task::getId).filter(Objects::nonNull).toList();

        Map<Long, List<Long>> dependencyIdsByTask = taskDependencyRepository.findByUserIdAndTaskIdIn(userId, ids).stream()
                .collect(Collectors.groupingBy(dependency -> dependency.getTask().getId(),
                        Collectors.mapping(dependency -> dependency.getBlocksTask().getId(), Collectors.toList())));
        Map<Long, List<Long>> blockingTaskIdsByTask = taskDependencyRepository.findByUserIdAndBlocksTaskIdIn(userId, ids).stream()
                .collect(Collectors.groupingBy(dependency -> dependency.getBlocksTask().getId(),
                        Collectors.mapping(dependency -> dependency.getTask().getId(), Collectors.toList())));
        Map<Long, List<Task>> subtasksByParent = taskRepository.findByUserIdAndParentTaskIdInOrderByPositionAscIdAsc(userId, ids).stream()
                .collect(Collectors.groupingBy(Task::getParentTaskId));
        Map<Long, TaskReadinessService.Readiness> readinessByTask = taskReadinessService.computeBatch(userId, tasks);

        for (Task task : tasks) {
            if (task.getId() != null) {
                task.setDependencyIds(dependencyIdsByTask.getOrDefault(task.getId(), List.of()));
                task.setBlockingTaskIds(blockingTaskIdsByTask.getOrDefault(task.getId(), List.of()));
                List<Task> subtasks = subtasksByParent.getOrDefault(task.getId(), List.of());
                task.setSubtaskIds(subtasks.stream().map(Task::getId).toList());
                task.setSubtaskCount(subtasks.size());
                task.setCompletedSubtaskCount((int) subtasks.stream().filter(subtask -> subtask.getStatus() == Status.DONE || subtask.getStatus() == Status.CANCELLED).count());
                applyReadiness(task, readinessByTask.get(task.getId()));
            }
            applyPriority(task);
        }
    }

    private void applyReadiness(Task task, TaskReadinessService.Readiness readiness) {
        if (readiness == null) {
            task.setBlocked(false);
            task.setReady(false);
            task.setBlockers(List.of());
            return;
        }
        task.setBlocked(readiness.blocked());
        task.setReady(readiness.ready());
        task.setBlockers(readiness.blockers());
    }

    private void applyPriority(Task task) {
        PriorityEngine.PriorityComputation c = priorityEngine.compute(task, new PriorityEngine.DependencyContext(task.getDependencyIds().size(), task.getBlockingTaskIds().size()));
        task.setDaysLeft(c.daysLeft());task.setOverdue(c.overdue());task.setUrgent(c.urgent());task.setPriorityScore(c.priorityScore());task.setPriorityCategory(c.priorityCategory());task.setAgeFlag(c.ageFlag());task.setPriorityReason(c.priorityReason());
    }

    public record DashboardSummary(int totalTasks, int activeTasks, int completedTasks, int overdueTasks, int dueToday, int dueThisWeek, int importantTasks, int deletedTasks, int blockedTasks, int waitingTasks, double completionRate, Map<Status, Long> byStatus, Map<PriorityCategory, Long> byPriorityCategory) {}
    public record TodayView(List<Task> overdue, List<Task> dueToday, List<Task> topPriority) {}
    public record DailyPlan(LocalDate date, List<Task> tasks) {}
}

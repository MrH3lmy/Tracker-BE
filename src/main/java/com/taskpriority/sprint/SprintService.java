package com.taskpriority.sprint;

import com.taskpriority.auth.CurrentUserService;
import com.taskpriority.common.exception.ResourceNotFoundException;
import com.taskpriority.model.Status;
import com.taskpriority.model.Task;
import com.taskpriority.repository.TaskRepository;
import com.taskpriority.repository.UserRepository;
import com.taskpriority.sprint.Sprint.State;
import com.taskpriority.sprint.SprintAssignmentRepository.Member;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

import static java.util.stream.Collectors.groupingBy;

/**
 * Sprints are account-wide. Board filters affect presentation only. Planned dates may overlap,
 * but only one sprint can be active at a time. Only explicit start and close change its state.
 * The backlog consists of all incomplete, non-deleted tasks without a current assignment.
 */
@Service
@Transactional
public class SprintService {
    private final CurrentUserService currentUser;
    private final UserRepository users;
    private final TaskRepository tasks;
    private final SprintRepository sprints;
    private final SprintAssignmentRepository assignments;

    public SprintService(CurrentUserService currentUser, UserRepository users, TaskRepository tasks,
                         SprintRepository sprints, SprintAssignmentRepository assignments) {
        this.currentUser = currentUser;
        this.users = users;
        this.tasks = tasks;
        this.sprints = sprints;
        this.assignments = assignments;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public List<SprintResponse> list() {
        Long owner = currentUser.requireUserId();
        var all = sprints.findByUserIdOrderByStartDateAscIdAsc(owner);
        var members = assignments.current(owner, null).stream().collect(groupingBy(Member::getSprintId));
        LocalDateTime now = now();
        return all.stream().map(s -> SprintResponse.from(s, s.state == State.CLOSED
                ? s.snapshot : report(s, members.getOrDefault(s.id, List.of()), now, false))).toList();
    }

    public SprintResponse create(SprintRequest request) {
        Sprint created = sprints.save(Sprint.planned(lockOwner(), request));
        return SprintResponse.from(created, new SprintReport(List.of(), List.of(), List.of(), List.of(), 0));
    }

    public void update(Long id, SprintRequest request) {
        requireSprint(lockOwner(), id).plan(request);
    }

    public void start(Long id) {
        Long owner = lockOwner();
        Sprint sprint = requireSprint(owner, id);
        sprint.requireState(State.PLANNED);
        if (sprints.existsByUserIdAndState(owner, State.ACTIVE)) {
            throw new IllegalArgumentException("Close the active sprint before starting another");
        }
        sprint.state = State.ACTIVE;
        sprint.startedAt = now();
    }

    public void assign(Long taskId, Long sprintId) {
        Long owner = lockOwner();
        Task task = tasks.findByUserIdAndId(owner, taskId).filter(t -> !t.isDeleted())
                .orElseThrow(() -> new ResourceNotFoundException("Task not found"));
        Sprint target = sprintId == null ? null : requireSprint(owner, sprintId);
        if (target != null && target.state == State.CLOSED) {
            throw new IllegalArgumentException("Tasks cannot be added to closed sprints");
        }
        var previous = assignments.findByUserIdAndTaskIdAndReleasedAtIsNull(owner, taskId);
        if (Objects.equals(previous.map(a -> a.sprintId).orElse(null), sprintId)) {
            return;
        }
        if (target != null && (task.getStatus() == Status.DONE || task.getStatus() == Status.CANCELLED)) {
            throw new IllegalArgumentException("Only unfinished tasks can be assigned to sprints");
        }
        LocalDateTime at = now();
        if (previous.isPresent()) {
            previous.get().releasedAt = at;
            // The database requires the old interval to end before the new one is inserted.
            assignments.flush();
        }
        if (target != null) {
            assignments.save(new SprintAssignment(target, taskId, at));
        }
    }

    public void close(Long id, Long carryToSprintId) {
        Long owner = lockOwner();
        Sprint sprint = requireSprint(owner, id);
        sprint.requireState(State.ACTIVE);
        Sprint target = carryToSprintId == null ? null : requireSprint(owner, carryToSprintId);
        if (target != null) {
            target.requireState(State.PLANNED);
        }
        LocalDateTime at = now();
        sprint.snapshot = report(sprint, assignments.current(owner, id), at, true);
        sprint.closedAt = at;
        sprint.state = State.CLOSED;
        assignments.release(owner, id, at);
        if (target != null) {
            assignments.saveAll(sprint.snapshot.carriedTaskIds().stream()
                    .map(taskId -> new SprintAssignment(target, taskId, at)).toList());
        }
    }

    /**
     * Count each finished session's recorded actual minutes once, at its end time, including
     * abandoned sessions with logged work. Both the sprint and the task assignment must have
     * been active then. Later moves preserve that credit. Never sum lifetime task totals.
     * On close, all unfinished tasks are carried, including those returned to the backlog.
     */
    private SprintReport report(Sprint sprint, List<Member> members, LocalDateTime until, boolean closing) {
        List<Long> all = new ArrayList<>();
        List<Long> completed = new ArrayList<>();
        List<Long> cancelled = new ArrayList<>();
        List<Long> carried = new ArrayList<>();
        for (Member member : members) {
            Long taskId = member.getTaskId();
            all.add(taskId);
            switch (member.getStatus()) {
                case DONE -> completed.add(taskId);
                case CANCELLED -> cancelled.add(taskId);
                default -> {
                    if (closing) carried.add(taskId);
                }
            }
        }
        long minutes = sprint.state == State.ACTIVE
                ? assignments.focusMinutes(sprint.userId, sprint.id, sprint.startedAt, until) : 0;
        return new SprintReport(all, completed, cancelled, carried, minutes);
    }

    private Sprint requireSprint(Long owner, Long id) {
        return sprints.findByUserIdAndId(owner, id)
                .orElseThrow(() -> new ResourceNotFoundException("Sprint not found"));
    }

    /** Serialize starts, moves and close/rollover for the same owner, including first assignments. */
    private Long lockOwner() {
        return users.findByIdForUpdate(currentUser.requireUserId())
                .orElseThrow(() -> new ResourceNotFoundException("User not found")).getId();
    }

    private static LocalDateTime now() {
        return LocalDateTime.now().truncatedTo(ChronoUnit.MICROS);
    }
}

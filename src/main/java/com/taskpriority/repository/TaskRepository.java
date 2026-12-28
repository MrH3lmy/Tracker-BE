package com.taskpriority.repository;

import com.taskpriority.board.BoardLaneResponse;
import com.taskpriority.model.Status;
import com.taskpriority.model.Task;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface TaskRepository extends JpaRepository<Task, Long>, JpaSpecificationExecutor<Task> {

    List<Task> findByUserId(Long userId);

    @Query("select new com.taskpriority.board.BoardLaneResponse(t.id, t.boardEpic, t.boardCategory) " +
            "from Task t where t.userId = :userId and (t.boardEpic is not null or t.boardCategory is not null) order by t.id")
    List<BoardLaneResponse> findBoardLanes(@Param("userId") Long userId);

    interface ProjectTotal {
        Long getProjectId();
        long getQuantity();
    }

    @Query("select t.projectId as projectId, count(t.id) as quantity from Task t " +
            "where t.userId = :userId and t.status = :status and (:taskId is null or t.id <> :taskId) group by t.projectId")
    List<ProjectTotal> columnTotalsExcluding(@Param("userId") Long userId, @Param("status") Status status,
                                            @Param("taskId") Long taskId);

    Optional<Task> findByUserIdAndId(Long userId, Long id);

    boolean existsByUserIdAndId(Long userId, Long id);

    /**
     * Same lookup as {@link #findByUserIdAndId}, but takes a {@code SELECT ... FOR UPDATE} row
     * lock on one endpoint task. Dependency writes lock both endpoints in ascending id order to
     * stabilize ownership/project state. The actual acyclic-graph serialization is broader and is
     * handled by the owning project/user graph-scope lock in {@code TaskService#addDependency}.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from Task t where t.userId = :userId and t.id = :id")
    Optional<Task> findByUserIdAndIdForUpdate(@Param("userId") Long userId, @Param("id") Long id);

    long deleteByUserIdAndId(Long userId, Long id);

    List<Task> findByUserIdAndStatus(Long userId, Status status);
    List<Task> findByUserIdAndProjectId(Long userId, Long projectId);

    @Query("select t from Task t where t.userId = :userId and t.dueDate <= :date and t.status <> :status")
    List<Task> findOverdueTasks(Long userId, LocalDate date, Status status);

    List<Task> findByUserIdAndDueDate(Long userId, LocalDate date);

    List<Task> findByUserIdAndFollowUpDate(Long userId, LocalDate date);

    List<Task> findByUserIdAndDueDateBetween(Long userId, LocalDate start, LocalDate end);

    // The board also displays older imports with no column link under their matching status.
    @Query("select t from Task t where t.userId = :userId and (t.boardColumnId = :columnId or " +
            "(t.boardColumnId is null and t.status = :status)) order by t.position, t.id")
    List<Task> findTasksForBoardColumn(@Param("userId") Long userId, @Param("columnId") Long columnId,
                                       @Param("status") Status status);

    interface LastPosition {
        Status getTaskStatus();
        int getLastPosition();
    }

    @Query("select t.status as taskStatus, max(t.position) as lastPosition from Task t " +
            "where t.userId = :userId group by t.status")
    List<LastPosition> lastPositions(@Param("userId") Long userId);

    List<Task> findByUserIdAndStatusOrderByPositionAscIdAsc(Long userId, Status status);

    List<Task> findByUserIdAndParentTaskIdOrderByPositionAscIdAsc(Long userId, Long parentTaskId);

    List<Task> findByUserIdAndParentTaskIdInOrderByPositionAscIdAsc(Long userId, Collection<Long> parentTaskIds);

    List<Task> findByUserIdAndParentTaskIdIsNullOrderByPositionAscIdAsc(Long userId);

    long countByUserIdAndParentTaskId(Long userId, Long parentTaskId);

    long countByUserIdAndParentTaskIdAndStatus(Long userId, Long parentTaskId, Status status);

    boolean existsByUserIdAndParentTaskIdAndStatusNotIn(Long userId, Long parentTaskId, List<Status> statuses);

    /**
     * The three "Today" buckets (issue #286) are built as separate, mutually-exclusive DB queries
     * rather than one query filtered in Java, so each stays index-friendly and the caller never
     * has to de-duplicate a task that could otherwise match more than one bucket. {@code projectId}
     * null means "any project" (global Today); non-null scopes to one project, reusing the same
     * idx_tasks_user_id_project_id index as the rest of the project-scoped task queries.
     */
    @Query("select t from Task t where t.userId = :userId and (:projectId is null or t.projectId = :projectId) " +
            "and t.status not in :closedStatuses and t.dueDate < :today")
    List<Task> findOverdueForToday(@Param("userId") Long userId, @Param("projectId") Long projectId,
                                    @Param("today") LocalDate today, @Param("closedStatuses") Collection<Status> closedStatuses);

    @Query("select t from Task t where t.userId = :userId and (:projectId is null or t.projectId = :projectId) " +
            "and t.status not in :closedStatuses and t.dueDate = :today")
    List<Task> findDueTodayForToday(@Param("userId") Long userId, @Param("projectId") Long projectId,
                                     @Param("today") LocalDate today, @Param("closedStatuses") Collection<Status> closedStatuses);

    /** Not overdue/due-today by construction: dueDate is null or strictly after today. */
    @Query("select t from Task t where t.userId = :userId and (:projectId is null or t.projectId = :projectId) " +
            "and t.status not in :closedStatuses and t.startDate = :today and (t.dueDate is null or t.dueDate > :today)")
    List<Task> findScheduledForToday(@Param("userId") Long userId, @Param("projectId") Long projectId,
                                      @Param("today") LocalDate today, @Param("closedStatuses") Collection<Status> closedStatuses);
}

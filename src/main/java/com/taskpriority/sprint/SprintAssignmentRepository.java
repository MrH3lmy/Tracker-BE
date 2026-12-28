package com.taskpriority.sprint;

import com.taskpriority.model.Status;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

interface SprintAssignmentRepository extends JpaRepository<SprintAssignment, Long> {
    interface Member {
        Long getSprintId();
        Long getTaskId();
        Status getStatus();
    }

    Optional<SprintAssignment> findByUserIdAndTaskIdAndReleasedAtIsNull(Long userId, Long taskId);

    @Query("""
            select a.sprintId as sprintId, t.id as taskId, t.status as status
            from SprintAssignment a join Task t on t.userId = a.userId and t.id = a.taskId
            where a.userId = :userId and a.releasedAt is null and t.deleted = false
              and (:sprintId is null or a.sprintId = :sprintId)
            order by a.sprintId, t.id
            """)
    List<Member> current(Long userId, Long sprintId);

    @Modifying
    @Query("""
            update SprintAssignment a set a.releasedAt = :at
            where a.userId = :userId and a.sprintId = :sprintId and a.releasedAt is null
            """)
    void release(Long userId, Long sprintId, LocalDateTime at);

    @Query("""
            select coalesce(sum(f.actualMinutes), 0) from FocusSession f
            where f.userId = :userId and f.endedAt >= :startedAt and f.endedAt < :until
              and f.status in (com.taskpriority.model.FocusSessionStatus.COMPLETED,
                               com.taskpriority.model.FocusSessionStatus.ABANDONED)
              and exists (select a.id from SprintAssignment a
                          where a.userId = f.userId and a.taskId = f.taskId and a.sprintId = :sprintId
                            and a.assignedAt <= f.endedAt and (a.releasedAt is null or f.endedAt < a.releasedAt))
            """)
    long focusMinutes(Long userId, Long sprintId, LocalDateTime startedAt, LocalDateTime until);
}

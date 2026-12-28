package com.taskpriority.sprint;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.LocalDateTime;

@Entity
@Table(name = "sprint_assignments")
public class SprintAssignment {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @Column(name = "user_id", nullable = false, updatable = false)
    Long userId;

    @Column(name = "task_id", nullable = false, updatable = false)
    Long taskId;

    @Column(name = "sprint_id", nullable = false, updatable = false)
    Long sprintId;

    @Column(name = "assigned_at", nullable = false, updatable = false)
    LocalDateTime assignedAt;

    @Column(name = "released_at")
    LocalDateTime releasedAt;

    protected SprintAssignment() {}

    SprintAssignment(Sprint sprint, Long taskId, LocalDateTime assignedAt) {
        this.userId = sprint.userId;
        this.sprintId = sprint.id;
        this.taskId = taskId;
        this.assignedAt = assignedAt;
    }
}

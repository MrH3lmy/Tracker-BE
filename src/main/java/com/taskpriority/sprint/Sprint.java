package com.taskpriority.sprint;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(name = "sprints")
public class Sprint {
    public enum State { PLANNED, ACTIVE, CLOSED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @Column(name = "user_id", nullable = false, updatable = false)
    Long userId;

    @Column(nullable = false, length = 80)
    String name;

    @Column(name = "start_date", nullable = false)
    LocalDate startDate;

    @Column(name = "end_date", nullable = false)
    LocalDate endDate;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    State state = State.PLANNED;

    @Column(name = "started_at")
    LocalDateTime startedAt;

    @Column(name = "closed_at")
    LocalDateTime closedAt;

    @JdbcTypeCode(SqlTypes.JSON)
    SprintReport snapshot;

    protected Sprint() {}

    static Sprint planned(Long userId, SprintRequest request) {
        Sprint sprint = new Sprint();
        sprint.userId = userId;
        sprint.plan(request);
        return sprint;
    }

    void plan(SprintRequest request) {
        requireState(State.PLANNED);
        if (request.endDate().isBefore(request.startDate())) {
            throw new IllegalArgumentException("The end date cannot be before the start date");
        }
        name = request.name().strip();
        startDate = request.startDate();
        endDate = request.endDate();
    }

    void requireState(State expected) {
        if (state != expected) {
            throw new IllegalArgumentException("Sprint must be " + expected);
        }
    }
}

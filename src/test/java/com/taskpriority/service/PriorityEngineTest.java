package com.taskpriority.service;

import com.taskpriority.auth.AuthenticatedUser;
import com.taskpriority.auth.CurrentUserService;
import com.taskpriority.model.*;
import com.taskpriority.repository.PriorityScoringSettingRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class PriorityEngineTest {
    private PriorityScoringSettingRepository repo;
    private PriorityEngine engine;

    @BeforeEach
    void setUp() {
        repo = mock(PriorityScoringSettingRepository.class);
        when(repo.findByUserIdAndSettingName(org.mockito.ArgumentMatchers.anyLong(), org.mockito.ArgumentMatchers.anyString())).thenReturn(Optional.empty());
        CurrentUserService currentUserService = mock(CurrentUserService.class);
        when(currentUserService.requireUserId()).thenReturn(1L);
        engine = new PriorityEngine(repo, currentUserService);
    }

    @Test
    void computesWaitingFollowUpAndReasonDeterministically() {
        Task task = new Task("Follow up vendor");
        task.setStatus(Status.WAITING);
        task.setImportant(true);
        task.setEffort(Effort.MEDIUM);
        task.setDueDate(LocalDate.now().plusDays(1));
        task.setFollowUpDate(LocalDate.now());
        task.setCreatedDate(LocalDateTime.now().minusDays(10));

        PriorityEngine.PriorityComputation c = engine.compute(task);
        assertEquals(1, c.daysLeft());
        assertFalse(c.overdue());
        assertTrue(c.urgent());
        assertEquals(82, c.priorityScore());
        assertEquals(PriorityCategory.DO_NOW, c.priorityCategory());
        assertEquals(AgeFlag.AGING, c.ageFlag());
        assertTrue(c.priorityReason().contains("followUp=" + LocalDate.now() + "(+10)"));
    }

    @Test
    void computesBlockedOverdueFollowUpAndStatusPenalty() {
        Task task = new Task("Wait unblock");
        task.setStatus(Status.BLOCKED);
        task.setImportant(false);
        task.setEffort(Effort.LARGE);
        task.setFollowUpDate(LocalDate.now().minusDays(2));
        task.setCreatedDate(LocalDateTime.now().minusDays(40));

        PriorityEngine.PriorityComputation c = engine.compute(task);
        assertNull(c.daysLeft());
        assertFalse(c.overdue());
        assertFalse(c.urgent());
        assertEquals(0, c.priorityScore());
        assertEquals(PriorityCategory.DELETE, c.priorityCategory());
        assertEquals(AgeFlag.STALE, c.ageFlag());
        assertTrue(c.priorityReason().contains("status=BLOCKED"));
    }

    @ParameterizedTest
    @EnumSource(value = Status.class, names = {"DONE", "CANCELLED"})
    void closedTasksRetainDatesWithoutDeadlineWarningsOrUrgencyPoints(Status closed) {
        Task task = new Task("Ship release");
        task.setStatus(closed);
        int scoreWithoutDeadline = engine.compute(task).priorityScore();
        task.setDueDate(LocalDate.now().minusDays(3));

        var closedResult = engine.compute(task);
        assertEquals(-3, closedResult.daysLeft());
        assertFalse(closedResult.overdue());
        assertFalse(closedResult.urgent());
        assertEquals(scoreWithoutDeadline, closedResult.priorityScore());
        assertTrue(closedResult.priorityReason().contains("overdue=false,urgent=false"));

        task.setStatus(Status.IN_PROGRESS);
        var reopened = engine.compute(task);
        assertTrue(reopened.overdue());
        assertTrue(reopened.urgent());
    }
}

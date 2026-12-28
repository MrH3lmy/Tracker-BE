package com.taskpriority.repository;

import com.taskpriority.model.BoardColumn;
import com.taskpriority.model.SavedBoardView;
import com.taskpriority.model.Status;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface BoardColumnRepository extends JpaRepository<BoardColumn, Long> {
    // Acquire every applicable layout in consistent order before reading task state or counts.
    // A move via another board (or the legacy endpoint) must contend for the same locks.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select v from SavedBoardView v where v.userId = :userId order by v.id")
    List<SavedBoardView> lockLayoutsForMove(@Param("userId") Long userId);

    // A user without saved layouts still has a shared canonical workflow to serialize reordering.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<BoardColumn> findFirstByUserIdOrderByIdAsc(Long userId);

    Optional<BoardColumn> findFirstByUserIdAndStatusOrderByPositionAsc(Long userId, Status status);
    List<BoardColumn> findAllByUserIdOrderByPositionAsc(Long userId);
    Optional<BoardColumn> findByUserIdAndId(Long userId, Long id);
}

package com.taskpriority.repository;

import com.taskpriority.model.SavedBoardView;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

import java.util.List;
import java.util.Optional;

public interface SavedBoardViewRepository extends JpaRepository<SavedBoardView, Long> {
    List<SavedBoardView> findByUserIdOrderByFavoriteDescNameAscIdAsc(Long userId);

    // Serialize layout edits and favorite toggles so neither overwrites the other's changes.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<SavedBoardView> findByUserIdAndId(Long userId, Long id);
}

package com.taskpriority.favorites;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;

interface SavedBoardSearchRepository extends JpaRepository<SavedBoardSearch, Long> {
    List<SavedBoardSearch> findByUserIdOrderByLabelAscIdAsc(Long userId);
    Optional<SavedBoardSearch> findByUserIdAndId(Long userId, Long id);

    @Query("select count(s) > 0 from Sprint s where s.userId = :userId and s.id = :id and s.state <> CLOSED")
    boolean hasOpenSprint(Long userId, Long id);
}

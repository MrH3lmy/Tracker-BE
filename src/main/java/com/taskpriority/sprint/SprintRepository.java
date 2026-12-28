package com.taskpriority.sprint;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

interface SprintRepository extends JpaRepository<Sprint, Long> {
    List<Sprint> findByUserIdOrderByStartDateAscIdAsc(Long userId);
    Optional<Sprint> findByUserIdAndId(Long userId, Long id);
    boolean existsByUserIdAndState(Long userId, Sprint.State state);
}

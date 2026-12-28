package com.taskpriority.favorites;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;

interface FavoriteRepository extends JpaRepository<Favorite, Long> {
    interface NamedTarget {
        Long getId();
        String getLabel();
    }

    // Retrieve only IDs and live labels, avoiding full board layouts and stale copied names.
    @Query("""
            select b.id as id, b.name as label from SavedBoardView b
            where b.userId = :userId and b.favorite = true order by b.name, b.id
            """)
    List<NamedTarget> boards(Long userId);

    @Query("""
            select p.id as id, p.name as label from Favorite f join f.project p
            where f.userId = :userId and p.userId = :userId order by p.name, p.id
            """)
    List<NamedTarget> projects(Long userId);

    List<Favorite> findByUserIdAndQueryTextIsNotNullOrderByQueryTextAscIdAsc(Long userId);
    Optional<Favorite> findByUserIdAndProjectId(Long userId, Long projectId);
    Optional<Favorite> findByUserIdAndQueryText(Long userId, String queryText);
    Optional<Favorite> findByUserIdAndIdAndQueryTextIsNotNull(Long userId, Long id);
}

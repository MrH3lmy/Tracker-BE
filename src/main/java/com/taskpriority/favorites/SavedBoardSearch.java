package com.taskpriority.favorites;

import com.taskpriority.model.Project;
import com.taskpriority.model.SavedBoardView;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;
import org.hibernate.type.SqlTypes;

import java.util.Map;

@Entity
@Table(name = "saved_board_searches", uniqueConstraints = @UniqueConstraint(columnNames = {"user_id", "label"}))
class SavedBoardSearch {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @Column(name = "user_id", nullable = false, updatable = false)
    Long userId;

    @Column(nullable = false, length = 80)
    String label;

    // Keep references for cascading deletes. The search itself has no effect on the board's layout.
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "board_id")
    @OnDelete(action = OnDeleteAction.CASCADE)
    SavedBoardView board;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "project_id")
    @OnDelete(action = OnDeleteAction.CASCADE)
    Project project;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    Map<String, String> filters;

    protected SavedBoardSearch() {}

    SavedBoardSearch(Long userId, BoardSearchRequest request, SavedBoardView board, Project project) {
        this.userId = userId;
        this.label = request.label();
        this.filters = request.filters();
        this.board = board;
        this.project = project;
    }

    FavoriteResponse toFavorite() {
        return new FavoriteResponse(FavoriteResponse.Kind.BOARD_SEARCH, id, label, null, filters);
    }
}

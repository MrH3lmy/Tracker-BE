package com.taskpriority.model;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.util.List;

/** A user's saved filters and presentation settings. Tasks stay in the canonical workflow. */
@Entity
@Table(name = "saved_board_views")
public class SavedBoardView {
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record DisplayColumn(String name, Status status, Integer wipLimit) {
        public DisplayColumn(String name, Status status) { this(name, status, null); }
    }

    public record Layout(List<Long> projectIds, List<DisplayColumn> columns) {
        public Layout {
            projectIds = List.copyOf(projectIds);
            columns = List.copyOf(columns);
        }
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private Long userId;

    @Column(nullable = false, length = 80)
    private String name;

    @Column(nullable = false)
    private boolean favorite;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private Layout layout;

    protected SavedBoardView() {}

    public SavedBoardView(Long userId, String name, Layout layout) {
        this.userId = userId;
        update(name, layout);
    }

    public void update(String name, Layout layout) {
        this.name = name;
        this.layout = layout;
    }

    public Long getId() { return id; }
    public String getName() { return name; }
    public boolean isFavorite() { return favorite; }
    public void setFavorite(boolean favorite) { this.favorite = favorite; }
    public Layout getLayout() { return layout; }
}

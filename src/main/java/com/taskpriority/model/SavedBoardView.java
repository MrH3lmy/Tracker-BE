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

import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/** A user's saved filters and presentation settings. Tasks stay in the canonical workflow. */
@Entity
@Table(name = "saved_board_views")
public class SavedBoardView {
    /** A drop from another column sets status. Other mapped statuses share the same space and limit. */
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public record DisplayColumn(String name, Status status, Integer wipLimit, List<Status> additionalStatuses) {
        public DisplayColumn {
            // Stored single-status layouts predate this property.
            additionalStatuses = additionalStatuses == null ? List.of() : List.copyOf(additionalStatuses);
        }
        public DisplayColumn(String name, Status status, Integer wipLimit) { this(name, status, wipLimit, List.of()); }
        public DisplayColumn(String name, Status status) { this(name, status, null); }

        public Set<Status> statuses() {
            EnumSet<Status> statuses = EnumSet.of(status);
            statuses.addAll(additionalStatuses);
            return statuses;
        }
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

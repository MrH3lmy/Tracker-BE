package com.taskpriority.favorites;

import com.taskpriority.model.Project;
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
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

@Entity
@Table(name = "favorites", uniqueConstraints = {
        @UniqueConstraint(columnNames = {"user_id", "project_id"}),
        @UniqueConstraint(columnNames = {"user_id", "query_text"})
})
public class Favorite {
    static final int MAX_QUERY_LENGTH = 500;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @Column(name = "user_id", nullable = false, updatable = false)
    Long userId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "project_id", updatable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    Project project;

    @Column(name = "query_text", length = MAX_QUERY_LENGTH, updatable = false)
    String queryText;

    protected Favorite() {}

    Favorite(Project project) {
        this.userId = project.getUserId();
        this.project = project;
    }

    Favorite(Long userId, String queryText) {
        this.userId = userId;
        this.queryText = queryText;
    }
}

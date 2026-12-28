CREATE TABLE sprints (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL CHECK (length(trim(name)) > 0),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL CHECK (end_date >= start_date),
    state VARCHAR(12) NOT NULL,
    started_at TIMESTAMP,
    closed_at TIMESTAMP,
    snapshot JSONB,
    UNIQUE (user_id, id),
    CHECK (
        (state = 'PLANNED' AND started_at IS NULL AND closed_at IS NULL AND snapshot IS NULL)
        OR (state = 'ACTIVE' AND started_at IS NOT NULL AND closed_at IS NULL AND snapshot IS NULL)
        OR (state = 'CLOSED' AND started_at IS NOT NULL AND closed_at IS NOT NULL
            AND closed_at >= started_at AND snapshot IS NOT NULL AND jsonb_typeof(snapshot) = 'object')
    )
);

CREATE UNIQUE INDEX uq_sprints_active ON sprints (user_id) WHERE state = 'ACTIVE';

-- Keep half-open membership intervals so moving a task never moves its past focus sessions.
CREATE TABLE sprint_assignments (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL,
    sprint_id BIGINT NOT NULL,
    task_id BIGINT NOT NULL,
    assigned_at TIMESTAMP NOT NULL,
    released_at TIMESTAMP CHECK (released_at >= assigned_at),
    FOREIGN KEY (user_id, sprint_id) REFERENCES sprints(user_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, task_id) REFERENCES tasks(user_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX uq_sprint_assignments_current
    ON sprint_assignments (user_id, task_id) WHERE released_at IS NULL;
CREATE INDEX idx_sprint_assignments_history
    ON sprint_assignments (user_id, sprint_id, task_id, assigned_at);
CREATE INDEX idx_focus_sessions_sprint_report
    ON focus_sessions (user_id, ended_at) WHERE ended_at IS NOT NULL;

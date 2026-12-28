-- Saved board views already hold their own favorite flag. Keep one source of truth for each pin.
CREATE TABLE favorites (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    project_id BIGINT,
    query_text VARCHAR(500),
    FOREIGN KEY (user_id, project_id) REFERENCES projects(user_id, id) ON DELETE CASCADE,
    CHECK ((project_id IS NOT NULL AND query_text IS NULL)
        OR (project_id IS NULL AND query_text IS NOT NULL AND length(trim(query_text)) > 0)),
    UNIQUE (user_id, project_id),
    UNIQUE (user_id, query_text)
);

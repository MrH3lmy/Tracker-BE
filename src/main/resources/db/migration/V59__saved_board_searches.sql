-- Named board searches are scoped to one owner. A deleted scope must never turn into "all tasks".
ALTER TABLE saved_board_views ADD CONSTRAINT uq_saved_board_views_owner_id UNIQUE (user_id, id);

CREATE TABLE saved_board_searches (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label VARCHAR(80) NOT NULL CHECK (btrim(label) <> ''),
    board_id BIGINT,
    project_id BIGINT,
    filters JSONB NOT NULL CHECK (jsonb_typeof(filters) = 'object'),
    FOREIGN KEY (user_id, board_id) REFERENCES saved_board_views(user_id, id) ON DELETE CASCADE,
    FOREIGN KEY (user_id, project_id) REFERENCES projects(user_id, id) ON DELETE CASCADE,
    UNIQUE (user_id, label)
);

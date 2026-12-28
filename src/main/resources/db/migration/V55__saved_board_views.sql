-- A named board saves display preferences over the owner's existing tasks.
-- Never duplicate boards/board_columns: those rows drive canonical task moves.
-- Project IDs are saved filter values. Removing the last selected project must
-- leave a filter that matches nothing, not an empty filter (all projects).
CREATE TABLE saved_board_views (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL CHECK (btrim(name) <> ''),
    favorite BOOLEAN NOT NULL DEFAULT FALSE,
    layout JSONB NOT NULL,
    CONSTRAINT ck_saved_board_layout CHECK (
        layout ? 'projectIds' AND jsonb_typeof(layout -> 'projectIds') = 'array'
        AND layout ? 'columns' AND jsonb_array_length(layout -> 'columns') = 7
    )
);

CREATE INDEX idx_saved_board_views_owner ON saved_board_views (user_id, favorite DESC, name, id);

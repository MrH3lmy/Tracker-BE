-- Lane labels belong to the task, so every board that shows it sees the same metadata.
ALTER TABLE tasks
    ADD COLUMN board_epic VARCHAR(80),
    ADD COLUMN board_category VARCHAR(80);

CREATE INDEX idx_tasks_lane_metadata ON tasks (user_id, id)
    WHERE board_epic IS NOT NULL OR board_category IS NOT NULL;

-- A display column can cover several task statuses. Existing seven-column
-- layouts stay valid and canonical board_columns rows are untouched.
ALTER TABLE saved_board_views
    DROP CONSTRAINT ck_saved_board_layout,
    ADD CONSTRAINT ck_saved_board_layout CHECK (
        layout ? 'projectIds' AND jsonb_typeof(layout -> 'projectIds') = 'array'
        AND layout ? 'columns' AND jsonb_array_length(layout -> 'columns') BETWEEN 1 AND 7
    );

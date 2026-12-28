package com.taskpriority.board;

import com.taskpriority.model.SavedBoardView;

import java.util.List;

public record BoardViewResponse(Long id, String name, List<Long> projectIds, boolean favorite,
                                List<SavedBoardView.DisplayColumn> columns) {
    static BoardViewResponse from(SavedBoardView view) {
        return new BoardViewResponse(view.getId(), view.getName(), view.getLayout().projectIds(),
                view.isFavorite(), view.getLayout().columns());
    }
}

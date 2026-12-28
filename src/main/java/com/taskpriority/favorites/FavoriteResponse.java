package com.taskpriority.favorites;

import com.fasterxml.jackson.annotation.JsonInclude;

/** IDs belong to the target kind. A board and project can share the same numeric ID. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record FavoriteResponse(Kind kind, Long id, String label, String query) {
    public enum Kind { BOARD, PROJECT, SEARCH }

    static FavoriteResponse search(Favorite search) {
        return new FavoriteResponse(Kind.SEARCH, search.id, search.queryText, search.queryText);
    }
}

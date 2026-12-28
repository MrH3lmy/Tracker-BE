package com.taskpriority.favorites;

import com.taskpriority.auth.CurrentUserService;
import com.taskpriority.common.exception.ResourceNotFoundException;
import com.taskpriority.favorites.FavoriteResponse.Kind;
import com.taskpriority.repository.ProjectRepository;
import com.taskpriority.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

@Service
@Transactional
public class FavoriteService {
    private final CurrentUserService currentUser;
    private final FavoriteRepository favorites;
    private final ProjectRepository projects;
    private final UserRepository users;

    public FavoriteService(CurrentUserService currentUser, FavoriteRepository favorites,
                           ProjectRepository projects, UserRepository users) {
        this.currentUser = currentUser;
        this.favorites = favorites;
        this.projects = projects;
        this.users = users;
    }

    @Transactional(readOnly = true)
    public List<FavoriteResponse> list() {
        Long userId = currentUser.requireUserId();
        List<FavoriteResponse> result = new ArrayList<>();
        favorites.boards(userId).forEach(b -> result.add(new FavoriteResponse(Kind.BOARD, b.getId(), b.getLabel(), null)));
        favorites.projects(userId).forEach(p -> result.add(new FavoriteResponse(Kind.PROJECT, p.getId(), p.getLabel(), null)));
        favorites.findByUserIdAndQueryTextIsNotNullOrderByQueryTextAscIdAsc(userId)
                .forEach(s -> result.add(FavoriteResponse.search(s)));
        return result;
    }

    public void setProject(Long projectId, boolean favorite) {
        Long userId = currentUser.requireUserId();
        var project = projects.findByUserIdAndIdForUpdate(userId, projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project not found"));
        var existing = favorites.findByUserIdAndProjectId(userId, projectId);
        if (favorite && existing.isEmpty()) {
            favorites.save(new Favorite(project));
        } else if (!favorite) {
            existing.ifPresent(favorites::delete);
        }
    }

    public FavoriteResponse saveSearch(String rawQuery) {
        String query = rawQuery.strip();
        if (query.isEmpty() || query.length() > Favorite.MAX_QUERY_LENGTH || query.indexOf('\0') >= 0) {
            throw new IllegalArgumentException("Search query must contain 1 to " + Favorite.MAX_QUERY_LENGTH + " characters");
        }
        Long userId = lockOwner();
        Favorite saved = favorites.findByUserIdAndQueryText(userId, query)
                .orElseGet(() -> favorites.save(new Favorite(userId, query)));
        return FavoriteResponse.search(saved);
    }

    public void deleteSearch(Long id) {
        Long userId = lockOwner();
        var search = favorites.findByUserIdAndIdAndQueryTextIsNotNull(userId, id)
                .orElseThrow(() -> new ResourceNotFoundException("Saved search not found"));
        favorites.delete(search);
    }

    // Serialize search changes even when an identical query has no row yet.
    private Long lockOwner() {
        return users.findByIdForUpdate(currentUser.requireUserId())
                .orElseThrow(() -> new ResourceNotFoundException("User not found")).getId();
    }
}

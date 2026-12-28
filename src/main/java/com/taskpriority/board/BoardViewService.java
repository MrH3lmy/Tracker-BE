package com.taskpriority.board;

import com.taskpriority.auth.CurrentUserService;
import com.taskpriority.common.exception.ResourceNotFoundException;
import com.taskpriority.model.SavedBoardView;
import com.taskpriority.model.Status;
import com.taskpriority.repository.ProjectRepository;
import com.taskpriority.repository.SavedBoardViewRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.List;

@Service
public class BoardViewService {
    private final SavedBoardViewRepository views;
    private final ProjectRepository projects;
    private final CurrentUserService currentUser;

    public BoardViewService(SavedBoardViewRepository views, ProjectRepository projects, CurrentUserService currentUser) {
        this.views = views;
        this.projects = projects;
        this.currentUser = currentUser;
    }

    @Transactional(readOnly = true)
    public List<BoardViewResponse> list() {
        return views.findByUserIdOrderByFavoriteDescNameAscIdAsc(currentUser.requireUserId())
                .stream().map(BoardViewResponse::from).toList();
    }

    @Transactional
    public BoardViewResponse create(BoardViewRequest request) {
        Long userId = currentUser.requireUserId();
        SavedBoardView view = new SavedBoardView(userId, request.name().strip(), layout(userId, request));
        return BoardViewResponse.from(views.save(view));
    }

    @Transactional
    public BoardViewResponse update(Long id, BoardViewRequest request) {
        Long userId = currentUser.requireUserId();
        SavedBoardView view = owned(userId, id);
        view.update(request.name().strip(), layout(userId, request));
        return BoardViewResponse.from(view);
    }

    @Transactional
    public BoardViewResponse favorite(Long id, boolean favorite) {
        SavedBoardView view = owned(currentUser.requireUserId(), id);
        view.setFavorite(favorite);
        return BoardViewResponse.from(view);
    }

    @Transactional
    public void delete(Long id) {
        views.delete(owned(currentUser.requireUserId(), id));
    }

    private SavedBoardView owned(Long userId, Long id) {
        return views.findByUserIdAndId(userId, id)
                .orElseThrow(() -> new ResourceNotFoundException("Board with id " + id + " not found"));
    }

    private SavedBoardView.Layout layout(Long userId, BoardViewRequest request) {
        List<Long> ids = request.projectIds();
        if (new HashSet<>(ids).size() != ids.size()) {
            throw new IllegalArgumentException("projectIds must be unique");
        }
        if (!ids.isEmpty() && projects.countByUserIdAndIdIn(userId, ids) != ids.size()) {
            throw new ResourceNotFoundException("One or more selected projects were not found");
        }

        // Unmapped statuses remain visible on the board, without changing any task records.
        EnumSet<Status> assigned = EnumSet.noneOf(Status.class);
        List<SavedBoardView.DisplayColumn> columns = new ArrayList<>();
        for (BoardViewRequest.Column column : request.columns()) {
            Status status = assign(column.status(), assigned);
            List<Status> additional = new ArrayList<>();
            if (column.additionalStatuses() != null) {
                for (String value : column.additionalStatuses()) additional.add(assign(value, assigned));
            }
            columns.add(new SavedBoardView.DisplayColumn(column.name().strip(), status, column.wipLimit(), additional));
        }
        return new SavedBoardView.Layout(ids, columns);
    }

    private static Status assign(String value, EnumSet<Status> assigned) {
        Status status;
        try {
            status = Status.valueOf(value);
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException("Unknown board column status", ex);
        }
        if (!assigned.add(status)) {
            throw new IllegalArgumentException("Duplicate board column status: " + status);
        }
        return status;
    }
}

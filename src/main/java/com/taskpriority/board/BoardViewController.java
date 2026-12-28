package com.taskpriority.board;

import com.taskpriority.common.exception.ApiErrorResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;

@RestController
@RequestMapping("/api/v1/boards")
public class BoardViewController {
    public record FavoriteRequest(@NotNull Boolean favorite) {}

    private final BoardViewService service;

    public BoardViewController(BoardViewService service) {
        this.service = service;
    }

    @GetMapping
    public List<BoardViewResponse> list() {
        return service.list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public BoardViewResponse create(@Validated @RequestBody BoardViewRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    public BoardViewResponse update(@PathVariable Long id, @Validated @RequestBody BoardViewRequest request) {
        return service.update(id, request);
    }

    @PatchMapping("/{id}/favorite")
    public BoardViewResponse favorite(@PathVariable Long id, @Validated @RequestBody FavoriteRequest request) {
        return service.favorite(id, request.favorite());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        service.delete(id);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiErrorResponse invalidBody(HttpServletRequest request) {
        return new ApiErrorResponse(Instant.now(), 400, "Bad Request", "Invalid board request body", request.getRequestURI());
    }
}

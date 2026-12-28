package com.taskpriority.favorites;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.taskpriority.common.exception.ApiErrorResponse;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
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
@RequestMapping("/api/v1/favorites")
public class FavoriteController {
    private final FavoriteService service;

    public FavoriteController(FavoriteService service) {
        this.service = service;
    }

    @GetMapping
    public List<FavoriteResponse> list() {
        return service.list();
    }

    @PutMapping("/projects/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void setProject(@PathVariable Long id, @RequestBody ObjectNode body) {
        if (body.size() != 1 || !body.path("favorite").isBoolean()) {
            throw new IllegalArgumentException("Specify a boolean favorite value");
        }
        service.setProject(id, body.get("favorite").booleanValue());
    }

    @PostMapping("/searches")
    @ResponseStatus(HttpStatus.CREATED)
    public FavoriteResponse saveSearch(@RequestBody ObjectNode body) {
        if (body.size() != 1 || !body.path("query").isTextual()) {
            throw new IllegalArgumentException("Specify a text search query");
        }
        return service.saveSearch(body.get("query").textValue());
    }

    @DeleteMapping("/searches/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteSearch(@PathVariable Long id) {
        service.deleteSearch(id);
    }

    @PostMapping("/board-searches")
    @ResponseStatus(HttpStatus.CREATED)
    public FavoriteResponse saveBoardSearch(@RequestBody ObjectNode body) {
        return service.saveBoardSearch(BoardSearchRequest.parse(body));
    }

    @DeleteMapping("/board-searches/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteBoardSearch(@PathVariable Long id) {
        service.deleteBoardSearch(id);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiErrorResponse invalidBody(HttpServletRequest request) {
        return new ApiErrorResponse(Instant.now(), 400, "Bad Request", "Invalid favorite request body", request.getRequestURI());
    }
}

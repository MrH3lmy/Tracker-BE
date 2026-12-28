package com.taskpriority.sprint;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.taskpriority.common.exception.ApiErrorResponse;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.annotation.Validated;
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
@RequestMapping("/api/v1/sprints")
public class SprintController {
    private final SprintService service;

    public SprintController(SprintService service) {
        this.service = service;
    }

    @GetMapping
    public List<SprintResponse> list() {
        return service.list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public SprintResponse create(@Validated @RequestBody SprintRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void update(@PathVariable Long id, @Validated @RequestBody SprintRequest request) {
        service.update(id, request);
    }

    @PostMapping("/{id}/start")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void start(@PathVariable Long id) {
        service.start(id);
    }

    @PostMapping("/{id}/close")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void close(@PathVariable Long id, @RequestBody ObjectNode request) {
        service.close(id, destination(request, "carryToSprintId"));
    }

    @PutMapping("/tasks/{taskId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void assign(@PathVariable Long taskId, @RequestBody ObjectNode request) {
        service.assign(taskId, destination(request, "sprintId"));
    }

    // Omission or a misspelled field must never silently move tasks back to the backlog.
    private static Long destination(ObjectNode request, String field) {
        JsonNode value = request.get(field);
        if (value != null && value.isNull()) return null;
        if (value == null || !value.isIntegralNumber() || !value.canConvertToLong() || value.longValue() <= 0) {
            throw new IllegalArgumentException("Specify " + field + " as a positive sprint ID or null for backlog");
        }
        return value.longValue();
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiErrorResponse invalidBody(HttpServletRequest request) {
        return new ApiErrorResponse(Instant.now(), 400, "Bad Request", "Invalid sprint request body", request.getRequestURI());
    }
}

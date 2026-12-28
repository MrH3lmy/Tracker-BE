package com.taskpriority.board;

import com.taskpriority.common.exception.ApiErrorResponse;
import com.taskpriority.service.TaskService;
import com.taskpriority.task.api.TaskApiMapper;
import com.taskpriority.task.api.TaskResponse;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;

@RestController
@RequestMapping("/api/v1/board-lanes")
public class BoardLaneController {
    private final TaskService tasks;
    private final TaskApiMapper mapper;

    public BoardLaneController(TaskService tasks, TaskApiMapper mapper) {
        this.tasks = tasks;
        this.mapper = mapper;
    }

    @GetMapping
    public List<BoardLaneResponse> lanes() {
        return tasks.boardLanes();
    }

    @PostMapping("/{taskId}/move")
    public TaskResponse move(@PathVariable Long taskId, @Validated @RequestBody BoardLaneMoveRequest request) {
        return mapper.toResponse(tasks.moveOnBoard(taskId, request));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiErrorResponse malformedRequest(HttpServletRequest request) {
        return new ApiErrorResponse(Instant.now(), 400, "Bad Request", "Invalid board move request", request.getRequestURI());
    }
}

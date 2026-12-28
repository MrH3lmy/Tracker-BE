package com.taskpriority.task.api;

import com.taskpriority.common.exception.ApiErrorResponse;
import com.taskpriority.task.application.ImportService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;

@RestController
@RequestMapping("/api/v1/import")
@Tag(name = "Import", description = "Bulk CSV and JSON import of tasks")
public class ImportController {
    private final ImportService importService;
    public ImportController(ImportService importService){this.importService=importService;}

    @Operation(summary = "Import tasks from raw CSV", description = "Parses the request body as CSV and returns the number of tasks imported.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Number of tasks imported"),
            @ApiResponse(responseCode = "400", description = "Malformed CSV or board WIP limit exceeded. No tasks imported.", content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @PostMapping("/csv")
    public int importCsv(@RequestBody String csv) {
        return importService.importCsv(csv).size();
    }

    @Operation(summary = "Import tasks from CSV with a detailed result", description = "Parses the request body as CSV and returns per-row import results, including validation errors for skipped rows.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Import result summary"),
            @ApiResponse(responseCode = "400", description = "Malformed CSV or board WIP limit exceeded. No tasks imported.", content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @PostMapping(value = "/tasks", consumes = {MediaType.TEXT_PLAIN_VALUE, "text/csv"})
    public ImportService.ImportResult importTasks(@RequestBody String csv) {
        return importService.importTasksCsv(csv);
    }

    @Operation(summary = "Import a JSON task list", description = "Validate every task and all applicable board limits before importing the batch.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Import result summary"),
            @ApiResponse(responseCode = "400", description = "Invalid JSON tasks or board WIP limit exceeded. No tasks imported.", content = @Content(schema = @Schema(implementation = ApiErrorResponse.class)))
    })
    @PostMapping(value = "/tasks", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ImportService.ImportResult importTasksJson(@Valid @RequestBody ImportTasksRequest request) {
        return importService.importTasksJson(request);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ApiErrorResponse invalidRequest(HttpMessageNotReadableException ex, HttpServletRequest request) {
        String message = ex.getMostSpecificCause() instanceof ImportTasksRequest.InvalidField field
                ? field.getMessage() : "Invalid import request body";
        return new ApiErrorResponse(Instant.now(), 400, "Bad Request", message + ". No tasks were imported.", request.getRequestURI());
    }
}

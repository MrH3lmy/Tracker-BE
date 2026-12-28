package com.taskpriority.task.application;

import com.taskpriority.auth.CurrentUserService;
import com.taskpriority.board.BoardMovePolicy;
import com.taskpriority.model.BoardColumn;
import com.taskpriority.model.Status;
import com.taskpriority.model.Task;
import com.taskpriority.repository.BoardColumnRepository;
import com.taskpriority.repository.TaskRepository;
import com.taskpriority.task.api.ImportTasksRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.StringReader;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class ImportService {
    private static final List<String> REQUIRED_COLUMNS = List.of("title", "description", "dueDate", "status", "important", "area", "effort");
    private final TaskRepository taskRepository;
    private final CurrentUserService currentUserService;
    private final BoardColumnRepository columns;

    public ImportService(TaskRepository taskRepository, CurrentUserService currentUserService, BoardColumnRepository columns) {
        this.taskRepository = taskRepository;
        this.currentUserService = currentUserService;
        this.columns = columns;
    }

    public record ImportResult(int importedCount, int skippedCount, List<String> validationErrors) {}

    @Transactional
    public List<Task> importCsv(String csv) {
        Long userId = currentUserService.requireUserId();
        List<Task> pending = new ArrayList<>();
        try (BufferedReader br = new BufferedReader(new StringReader(csv))) {
            String line;
            boolean first = true;
            while ((line = br.readLine()) != null) {
                if (line.isBlank()) continue;
                String[] fields = readFields(line, br);
                boolean header = first && fields[0].trim().equalsIgnoreCase("title")
                        && (fields.length == 1 || fields[1].trim().equalsIgnoreCase("description"));
                first = false;
                if (header) continue;
                Task t = new Task(validateTitle(fields[0]));
                t.setUserId(userId);
                if (fields.length > 1) t.setDescription(fields[1].trim());
                pending.add(t);
            }
            return saveBatch(userId, pending);
        } catch (IOException e) {
            throw new IllegalArgumentException("Invalid CSV payload", e);
        }
    }

    @Transactional
    public ImportResult importTasksCsv(String csv) {
        Long userId = currentUserService.requireUserId();
        List<String> errors = new ArrayList<>();
        List<Task> pending = new ArrayList<>();
        int skippedCount = 0;
        try (BufferedReader br = new BufferedReader(new StringReader(csv))) {
            String headerLine = br.readLine();
            if (headerLine == null || headerLine.isBlank()) {
                return new ImportResult(0, 0, List.of("CSV header is required"));
            }
            List<String> headers = Arrays.stream(readFields(headerLine, br)).map(String::trim).toList();
            if (!headers.equals(REQUIRED_COLUMNS)) {
                return new ImportResult(0, 0, List.of("CSV columns must exactly match: " + String.join(",", REQUIRED_COLUMNS)));
            }
            Map<String, Integer> idx = java.util.stream.IntStream.range(0, headers.size()).boxed().collect(Collectors.toMap(headers::get, i -> i));
            String line;
            int row = 1;
            while ((line = br.readLine()) != null) {
                row++;
                if (line.isBlank()) { skippedCount++; continue; }
                String[] cols = readFields(line, br);
                if (cols.length != headers.size()) {
                    skippedCount++;
                    errors.add("Row " + row + ": invalid column count");
                    continue;
                }
                try {
                    Task t = new Task();
                    t.setUserId(userId);
                    t.setTitle(validateTitle(cols[idx.get("title")]));
                    t.setDescription(cols[idx.get("description")].trim());
                    String dueDateValue = cols[idx.get("dueDate")].trim();
                    t.setDueDate(dueDateValue.isBlank() ? null : LocalDate.parse(dueDateValue));
                    t.setStatus(Status.valueOf(cols[idx.get("status")].trim().toUpperCase(Locale.ROOT)));
                    t.setImportant(Boolean.parseBoolean(cols[idx.get("important")].trim()));
                    t.setArea(com.taskpriority.model.Area.valueOf(cols[idx.get("area")].trim().toUpperCase(Locale.ROOT)));
                    t.setEffort(com.taskpriority.model.Effort.valueOf(cols[idx.get("effort")].trim().toUpperCase(Locale.ROOT)));
                    pending.add(t);
                } catch (IllegalArgumentException | DateTimeParseException ex) {
                    skippedCount++;
                    errors.add("Row " + row + ": " + ex.getMessage());
                }
            }
        } catch (IOException e) {
            throw new IllegalArgumentException("Invalid CSV payload", e);
        }
        int importedCount = saveBatch(userId, pending).size();
        return new ImportResult(importedCount, skippedCount, errors);
    }

    @Transactional
    public ImportResult importTasksJson(ImportTasksRequest request) {
        Long userId = currentUserService.requireUserId();
        List<Task> pending = new ArrayList<>();
        for (ImportTasksRequest.Row row : request.tasks()) {
            Task task = new Task(validateTitle(row.title()));
            task.setUserId(userId);
            task.setDescription(row.description());
            task.setDueDate(row.dueDate());
            task.setImportant(row.important());
            if (row.status() != null) task.setStatus(row.status());
            if (row.area() != null) task.setArea(row.area());
            if (row.effort() != null) task.setEffort(row.effort());
            pending.add(task);
        }
        return new ImportResult(saveBatch(userId, pending).size(), 0, List.of());
    }

    /** Quoted fields can contain commas, doubled quotes and line breaks. */
    private static String[] readFields(String line, BufferedReader reader) throws IOException {
        List<String> fields = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        boolean quoted = false;
        while (true) {
            for (int i = 0; i < line.length(); i++) {
                char ch = line.charAt(i);
                if (quoted && ch == '"') {
                    if (i + 1 < line.length() && line.charAt(i + 1) == '"') {
                        field.append('"');
                        i++;
                    } else {
                        quoted = false;
                    }
                } else if (!quoted && ch == '"' && field.isEmpty()) {
                    quoted = true;
                } else if (!quoted && ch == ',') {
                    fields.add(field.toString());
                    field.setLength(0);
                } else {
                    field.append(ch);
                }
            }
            if (!quoted) break;
            line = reader.readLine();
            if (line == null) throw new IllegalArgumentException("Unclosed quoted CSV field");
            field.append('\n');
        }
        fields.add(field.toString());
        return fields.toArray(String[]::new);
    }

    private static String validateTitle(String value) {
        String title = value.trim();
        if (title.isBlank()) throw new IllegalArgumentException("title is required");
        if (title.length() > 255) throw new IllegalArgumentException("title must be at most 255 characters");
        return title;
    }

    // Keep policy and persistence failures outside row parsing. A rejected batch must roll back
    // the whole transaction, including rows in other statuses that would fit individually.
    private List<Task> saveBatch(Long userId, List<Task> pending) {
        if (pending.isEmpty()) return List.of();
        Map<Status, Long> additions = new EnumMap<>(Status.class);
        for (Task task : pending) additions.merge(task.getStatus(), 1L, Long::sum);
        BoardMovePolicy.forUpdate(userId, columns, taskRepository).checkUnassignedImport(userId, additions);

        // Append in file order under the same board locks. Read the workflow and
        // current positions once per batch, including for mixed-status imports.
        Map<Status, Long> columnIds = new EnumMap<>(Status.class);
        for (BoardColumn column : columns.findAllByUserIdOrderByPositionAsc(userId)) {
            if (column.getStatus() != null) columnIds.putIfAbsent(column.getStatus(), column.getId());
        }
        Map<Status, Integer> positions = new EnumMap<>(Status.class);
        for (TaskRepository.LastPosition last : taskRepository.lastPositions(userId)) {
            positions.put(last.getTaskStatus(), Math.max(0, last.getLastPosition()));
        }
        for (Task task : pending) {
            Status status = task.getStatus();
            task.setBoardColumnId(columnIds.get(status));
            task.setPosition(positions.merge(status, BoardColumn.TASK_POSITION_STEP, Math::addExact));
        }
        return taskRepository.saveAll(pending);
    }
}

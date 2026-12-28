# API Docs

## Complete task

### `PATCH /api/v1/tasks/{id}/complete`

Marks a task complete.

- Non-recurring task result:
  - `status = DONE`
  - `completedDate = now`
- Recurring task result (same-task reset strategy):
  - Recurrence metadata updated:
    - `lastCompletedDate`
    - `nextDueDate`
  - Task lifecycle reset:
    - `status = NOT_STARTED`
    - `dueDate = nextDueDate`
    - `completedDate = null`

### Supported recurrence frequencies

- `DAILY`
- `WEEKLY` (with `daysOfWeek` constraints)
- `MONTHLY` (with `dayOfMonth` constraints)
- `YEARLY` (with `annualDate` constraints)

All frequencies support `interval >= 1`.

## Named boards

Each named board is a private view of the current user's tasks. A board saves a project scope and an ordered layout. The original global board and its canonical task columns remain available through `GET /api/v1/board-columns`.

| Method | Path | Success |
| --- | --- | --- |
| GET | `/api/v1/boards` | 200 with an array, favorites first |
| POST | `/api/v1/boards` | 201 with the new board |
| PUT | `/api/v1/boards/{id}` | 200 with the replacement layout, preserving favorite state |
| PATCH | `/api/v1/boards/{id}/favorite` | 200 with the updated board. Send `{"favorite":true}` or `{"favorite":false}`. |
| DELETE | `/api/v1/boards/{id}` | 204. Tasks, projects, dependencies and notes are preserved. |

POST and PUT use the same request format. Supply project IDs owned by the signed-in account. The order of the seven column objects determines their display order.

```json
{
  "name": "Release planning",
  "projectIds": [12, 31],
  "columns": [
    {"status": "BACKLOG", "name": "Backlog"},
    {"status": "NOT_STARTED", "name": "Ready to start"},
    {"status": "IN_PROGRESS", "name": "Building"},
    {"status": "WAITING", "name": "Waiting"},
    {"status": "BLOCKED", "name": "Blocked"},
    {"status": "DONE", "name": "Shipped"},
    {"status": "CANCELLED", "name": "Cancelled"}
  ]
}
```

Responses add `id` and `favorite`. Use an empty `projectIds` array for all projects, including unassigned tasks. Deleted project IDs remain in saved scopes until the owner removes them. This prevents a narrowly scoped board from expanding to every project.

Board names are limited to 80 characters and column labels to 40. Each status must appear once. Invalid layouts return 400. Unknown or inaccessible board and project IDs return 404.

The web app opens `/tasks/board?board=42`. Optional parameters include `project`, `priority` (important or unflagged), `status`, `tag` (a hashtag without the leading #), `q`, `focus`, `column` and `card`. Filters operate within a board's saved scope. Moves use the canonical column ID and a zero-based index in the full destination column after removing the moving task.

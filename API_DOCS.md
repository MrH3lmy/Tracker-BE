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

POST and PUT use the same request format. Supply project IDs owned by the signed-in account. Supply one to seven columns in display order.

```json
{
  "name": "Release planning",
  "projectIds": [12, 31],
  "columns": [
    {"status": "BACKLOG", "name": "Backlog"},
    {"status": "NOT_STARTED", "name": "Ready to start"},
    {"status": "IN_PROGRESS", "name": "Building"},
    {"status": "WAITING", "additionalStatuses": ["BLOCKED"], "name": "On hold", "wipLimit": 4},
    {"status": "DONE", "name": "Shipped"},
    {"status": "CANCELLED", "name": "Cancelled"}
  ]
}
```

Responses add `id` and `favorite`. Use an empty `projectIds` array for all projects, including unassigned tasks. Deleted project IDs remain in saved scopes until the owner removes them. This prevents a narrowly scoped board from expanding to every project.

Board names are limited to 80 characters and column labels to 40. Each column has one default `status` and may include `additionalStatuses`. Every workflow status can appear at most once per layout. Unknown or duplicate mappings and empty layouts return 400. Unknown or inaccessible board and project IDs return 404.

For example, “On hold” displays both waiting and blocked cards. An incoming drop sets `WAITING`. The move menu can select either status. A reorder or lane change inside the column retains the original status. The limit of four counts both statuses together across the board's entire project scope. Switching between the two statuses uses no additional capacity on this board.

Editing a layout leaves tasks unchanged. The web board groups tasks with omitted statuses under **Unmapped**. Move them out or map their status in board settings. Incoming moves to Unmapped require an explicit status via the move menu.

The web app opens `/tasks/board?board=42`. Optional parameters include `project`, `priority` (important or unflagged), `status`, `tag` (a hashtag without the leading #), `q`, `focus`, `column` and `card`. Filters operate within a board's saved scope. Moves use the canonical column ID and a zero-based index in the full destination column after removing the moving task.

## Workspace navigation and favorites

The web dashboard lives at `/dashboard`. Use `/focus` for task-linked and independent focus sessions. Desktop and mobile navigation share the same account favorites.

The calendar routes use `date=YYYY-MM-DD` as a shared day for Month, Week and Day. Day accepts `focus=work` or `focus=training`. Auto-plan accepts `tab=board`, `tab=today` or `tab=weekly`. The task list supports `scope=active`, `scope=done` and `scope=archive` alongside existing filters.

Opening a task in the same tab keeps the originating view in browser history. Its return link and Cancel restore that view. A direct `/tasks/{id}` link falls back to All tasks.

The standalone backlog, each sprint planner and each board's backlog drawer remember the planning list, text, filter, ordering and page independently within the current browser tab and account. **Reset planning view** restores the defaults for just that list. This state is separate from saved searches and uses no new API.

| Method | Path | Request and success |
| --- | --- | --- |
| GET | `/api/v1/favorites` | 200 with an array of pinned boards, projects and searches for the signed-in user |
| PUT | `/api/v1/favorites/projects/{id}` | Send `{"favorite":true}` to pin or `{"favorite":false}` to unpin. Returns 204. |
| POST | `/api/v1/favorites/searches` | Send `{"query":"launch notes"}`. Returns 201 with the saved search. Saving the same trimmed query again returns the same ID. |
| DELETE | `/api/v1/favorites/searches/{id}` | Remove a saved search. Returns 204. |
| POST | `/api/v1/favorites/board-searches` | Save a named board search. Returns 201 with the new or existing favorite for these criteria. |
| DELETE | `/api/v1/favorites/board-searches/{id}` | Remove the named search. Returns 204 and preserves board stars and tasks. |

Each entry has a `kind` (`BOARD`, `PROJECT`, `SEARCH` or `BOARD_SEARCH`), an `id` and a `label`. Use the kind and ID together. Board and project IDs refer to the original resources. Global searches also include the `query` to open in `/search?q=...`. Use the board favorite endpoint above to pin or unpin a board.

Queries must contain 1 to 500 characters after trimming. Invalid requests return 400. Missing or inaccessible projects and saved searches return 404.

### Named board searches

Open **Filters** on a board, choose criteria and enter a name under **Save search to Favorites**. A `BOARD_SEARCH` opens `/tasks/board` with the saved `filters` as URL parameters. Use the same Filters panel to remove a search. The board star and search are independent.

```json
{
  "label": "Launch blockers",
  "filters": {
    "board": "42",
    "project": "3",
    "priority": "important",
    "status": "BLOCKED",
    "tag": "launch",
    "group": "PROJECT",
    "sprint": "5"
  }
}
```

Send filter values as strings. Omit `board` for All tasks. Other optional fields include `focus` (`work` or `training`) and `q` (task text or ID). Use `project=none` for unassigned work. Search names must be unique within the account and contain 1–80 characters. A search requires at least one criterion beyond the board ID. Unknown fields, including `card`, `column` and arbitrary URLs, return 400. Missing or inaccessible boards, projects and open sprints return 404. Deleting a referenced board or filtered project removes its searches.

## Swimlanes and work limits

The board accepts `group=PROJECT`, `PRIORITY`, `EPIC` or `CATEGORY`, and `sprint=<open sprint ID>`. Omit either parameter for an ungrouped board or continuous Kanban. These choices stay in the URL with the board filters and open card.

A saved column can include a numeric `wipLimit` from 1 to 9999. Omit it or use null for unlimited work. Each limit counts cards across all mapped statuses in the saved board’s project scope, including cards hidden by the current filter or sprint. Entering any full scope fails with HTTP 400 and an explanation in `message`. Reordering in place and moving work out remain possible. Ordinary task creates, updates, completion, project changes and column moves use the same checks. CSV and JSON imports check the entire batch against each applicable limit. A capacity failure returns 400 before any rows are written.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/api/v1/board-lanes` | 200 with the account’s tasks that have an epic or category. Fields are `taskId`, `epic` and `category`. Missing labels mean unassigned. |
| POST | `/api/v1/board-lanes/{taskId}/move` | 200 with the updated task. The lane, status and ordering change together or all roll back. |

For example, this request changes the task’s epic and places it first in column 5.

```json
{"boardId":42,"boardColumnId":5,"position":0,"lane":"EPIC","value":"Checkout"}
```

Omit `boardId` for the global board. Both the source and destination must be in scope for a named board. The zero-based position uses the full destination column. For a column-only move, omit both `lane` and `value`.

| Lane | Allowed value |
| --- | --- |
| PROJECT | A project ID as a string or null to unassign. Confirm reassignment in the client. Remove incoming and outgoing dependencies before moving a task to another project. |
| PRIORITY | `important` or `unflagged` |
| EPIC, CATEGORY | A trimmed label of up to 80 characters. Send null or a blank string to clear it. |

## Backlog and sprints

Sprints belong to an account. A task on multiple boards has one current sprint assignment. The backlog contains unfinished, unassigned tasks regardless of workflow column. The board drawer narrows that list to the current scope and filters. The standalone views are `/backlog`, `/sprints` and `/reports`.

| Method | Path | Request and success |
| --- | --- | --- |
| GET | `/api/v1/sprints` | 200 with planned, active and closed sprints and their reports |
| POST | `/api/v1/sprints` | Send `name`, `startDate` and `endDate`. Returns 201 with the planned sprint. |
| PUT | `/api/v1/sprints/{id}` | Replace the name and dates of a planned sprint. Returns 204. |
| POST | `/api/v1/sprints/{id}/start` | Start a planned sprint. Only one sprint can be active. Returns 204. |
| PUT | `/api/v1/sprints/tasks/{taskId}` | Send `{"sprintId":7}` to assign unfinished work or `{"sprintId":null}` for backlog. Returns 204. |
| POST | `/api/v1/sprints/{id}/close` | Send `{"carryToSprintId":8}` for a planned sprint or `{"carryToSprintId":null}` for backlog. Returns 204. |

Names are at most 80 characters. Dates use YYYY-MM-DD, with the end on or after the start. Dates do not trigger automatic transitions. Assignment and close require explicit destination fields, even for backlog.

Each sprint includes `id`, name, dates, `state` (PLANNED, ACTIVE or CLOSED), `taskIds`, `completedTaskIds`, `cancelledTaskIds`, `carriedTaskIds` and `focusMinutes`. The planned count reflects current membership until close. Closing freezes that membership and its outcomes. Only unfinished tasks carry forward. Carried work includes tasks returned to backlog. Focus sums actual minutes from completed or abandoned sessions ending while the task belonged to the active sprint. Moving a task later leaves those minutes in their original sprint.

## Importing tasks

Imports append tasks to each matching workflow column in file order. Editing older imported cards preserves their original order. An explicit move sets their position.

- Send simple CSV with a title and optional description as `text/plain` to `POST /api/v1/import/csv`. The response is the number of imported tasks.
- For detailed CSV, send `text/plain` or `text/csv` to `POST /api/v1/import/tasks`. The header is `title,description,dueDate,status,important,area,effort`. Invalid rows are reported separately. All valid rows must fit before any of them are saved.
- The same `/api/v1/import/tasks` endpoint accepts `application/json`. Example payload below. Only `title` is required. Dates use YYYY-MM-DD. Unknown fields or invalid values reject the batch. Successful responses include `importedCount`, `skippedCount` and `validationErrors`.

```json
{"tasks":[{"title":"Check mobile navigation","area":"WORK","important":true,"status":"NOT_STARTED"}]}
```

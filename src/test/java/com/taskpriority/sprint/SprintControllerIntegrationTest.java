package com.taskpriority.sprint;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.taskpriority.model.Area;
import com.taskpriority.model.FocusSession;
import com.taskpriority.model.FocusSessionStatus;
import com.taskpriority.model.Status;
import com.taskpriority.model.Task;
import com.taskpriority.repository.FocusSessionRepository;
import com.taskpriority.repository.TaskRepository;
import com.taskpriority.repository.UserRepository;
import com.taskpriority.support.TestAuthSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.test.context.TestSecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local-test")
class SprintControllerIntegrationTest {
    private static final String API = "/api/v1/sprints";
    private static final String ASSIGN = API + "/tasks/{taskId}";
    private static final String START = API + "/{id}/start";
    private static final String CLOSE = API + "/{id}/close";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired TaskRepository tasks;
    @Autowired FocusSessionRepository sessions;
    @Autowired SprintService service;

    private Long userId;

    @BeforeEach
    void login() {
        userId = TestAuthSupport.loginAsNewUser(users).getId();
    }

    private Task task() {
        Task task = new Task("Ship");
        task.setUserId(userId);
        task.setActualMinutes(999);
        return tasks.save(task);
    }

    private ObjectNode plan(String name) {
        return mapper.createObjectNode().put("name", name)
                .put("startDate", "2026-02-01").put("endDate", "2026-02-01");
    }

    private ResultActions send(MockHttpServletRequestBuilder request, JsonNode body) throws Exception {
        return mvc.perform(request.contentType(APPLICATION_JSON).content(body.toString()));
    }

    private JsonNode read(ResultActions result) throws Exception {
        return mapper.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private JsonNode list() throws Exception {
        return read(mvc.perform(get(API)).andExpect(status().isOk()));
    }

    private static void assertIds(JsonNode sprint, String field, Task... expected) {
        JsonNode ids = sprint.path(field);
        assertTrue(ids.isArray(), field);
        assertEquals(expected.length, ids.size(), field);
        for (int i = 0; i < expected.length; i++) {
            assertEquals(expected[i].getId(), ids.get(i).longValue(), field);
        }
    }

    private long create(String name) throws Exception {
        JsonNode sprint = read(send(post(API), plan(name)).andExpect(status().isCreated()));
        assertEquals("PLANNED", sprint.path("state").asText());
        assertEquals(name.strip(), sprint.path("name").asText());
        assertIds(sprint, "taskIds");
        return sprint.get("id").asLong();
    }

    private ResultActions assign(Task task, Long id) throws Exception {
        return send(put(ASSIGN, task.getId()), mapper.createObjectNode().put("sprintId", id));
    }

    private ResultActions close(long id, Long target) throws Exception {
        return send(post(CLOSE, id), mapper.createObjectNode().put("carryToSprintId", target));
    }

    private void start(long id) throws Exception {
        mvc.perform(post(START, id)).andExpect(status().isNoContent());
    }

    private void focus(Task task, int minutes, FocusSessionStatus status) {
        FocusSession session = new FocusSession();
        session.setUserId(userId);
        session.setTaskId(task.getId());
        session.setStartedAt(LocalDateTime.now().minusMinutes(minutes));
        session.setActualMinutes(minutes);
        session.setStatus(status);
        if (status == FocusSessionStatus.COMPLETED || status == FocusSessionStatus.ABANDONED) {
            session.setEndedAt(LocalDateTime.now());
        }
        sessions.save(session);
    }

    @Test
    void dailyPlannerCountsOneTaskOnceAcrossOverlappingBoardsAndSprintRollover() throws Exception {
        Task work = task();
        work.setArea(Area.WORK);
        work.setDueDate(LocalDate.now());
        tasks.save(work);
        for (String name : List.of("Launch", "Work")) {
            var layout = mapper.createObjectNode().put("name", name);
            layout.putArray("projectIds");
            var columns = layout.putArray("columns");
            for (Status status : Status.values()) {
                columns.addObject().put("status", status.name()).put("name", status.name());
            }
            send(post("/api/v1/boards"), layout).andExpect(status().isCreated());
        }
        long first = create("One");
        long second = create("Two");
        assign(work, first).andExpect(status().isNoContent());
        start(first);
        close(first, second).andExpect(status().isNoContent());
        start(second);

        var today = read(mvc.perform(get("/api/v1/planning/today")).andExpect(status().isOk()));
        assertEquals(1, today.path("dueToday").size());
        assertEquals(work.getId().longValue(), today.path("dueToday").get(0).path("id").asLong());
        assertEquals(0, today.path("overdue").size());
        assertEquals(0, today.path("topPriority").size());
    }

    @Test
    void validatesPlansAndRequiresManualTransitionsAndExplicitBacklogChoice() throws Exception {
        send(post(API), plan("  ")).andExpect(status().isBadRequest());
        send(post(API), plan("a".repeat(81))).andExpect(status().isBadRequest());
        send(post(API), plan("Invalid").put("endDate", "2026-01-30")).andExpect(status().isBadRequest());
        send(post(API), plan("Missing").putNull("endDate")).andExpect(status().isBadRequest());
        send(post(API), plan("Invalid").put("startDate", "never")).andExpect(status().isBadRequest());
        long id = create("  Plan  ");
        send(put(API + "/{id}", id), plan("Edited")).andExpect(status().isNoContent());
        assertEquals("Edited", list().get(0).get("name").asText());
        close(id, null).andExpect(status().isBadRequest());
        long next = create("Overlap");
        Task task = task();
        assign(task, id).andExpect(status().isNoContent());
        start(id);
        mvc.perform(post(START, next)).andExpect(status().isBadRequest());
        send(put(API + "/{id}", id), plan("Too late")).andExpect(status().isBadRequest());
        for (String invalid : List.of("{}", "null", "[]", "{\"sprintId\":null}", "{\"carryToSprintId\":1.5}",
                "{\"carryToSprintId\":\"2\"}", "{\"carryToSprintId\":0}")) {
            mvc.perform(post(CLOSE, id).contentType(APPLICATION_JSON).content(invalid))
                    .andExpect(status().isBadRequest());
        }
        close(id, id).andExpect(status().isBadRequest());
        close(id, null).andExpect(status().isNoContent());
        assertIds(list().get(0), "carriedTaskIds", task);
        assertIds(list().get(1), "taskIds");
        close(id, next).andExpect(status().isBadRequest());
        mvc.perform(post(START, id)).andExpect(status().isBadRequest());
        assign(task, id).andExpect(status().isBadRequest());
        start(next);
        close(next, id).andExpect(status().isBadRequest());
        assign(task, next).andExpect(status().isNoContent());
    }

    @Test
    void snapshotsOutcomesAndCarriesOnlyUnfinishedTasksWithoutChangingTheTasks() throws Exception {
        long first = create("Now");
        long second = create("Next");
        Task done = task(), cancelled = task(), unfinished = task(), deleted = task();
        start(first);
        for (Task item : List.of(done, cancelled, unfinished, deleted)) {
            assign(item, first).andExpect(status().isNoContent());
        }
        done.setStatus(Status.DONE);
        cancelled.setStatus(Status.CANCELLED);
        unfinished.setStatus(Status.WAITING);
        deleted.setDeleted(true);
        tasks.saveAll(List.of(done, cancelled, unfinished, deleted));
        assign(deleted, second).andExpect(status().isNotFound());
        assign(done, second).andExpect(status().isBadRequest());
        assign(cancelled, second).andExpect(status().isBadRequest());
        assertIds(list().get(0), "carriedTaskIds");
        close(first, second).andExpect(status().isNoContent());
        JsonNode result = list();
        JsonNode frozen = result.get(0);
        assertEquals("CLOSED", frozen.get("state").asText());
        assertIds(frozen, "taskIds", done, cancelled, unfinished);
        assertIds(frozen, "completedTaskIds", done);
        assertIds(frozen, "cancelledTaskIds", cancelled);
        assertIds(frozen, "carriedTaskIds", unfinished);
        assertEquals(frozen.get("carriedTaskIds"), result.get(1).get("taskIds"));
        assertEquals(Status.WAITING, tasks.findById(unfinished.getId()).orElseThrow().getStatus());
        done.setStatus(Status.IN_PROGRESS);
        unfinished.setStatus(Status.DONE);
        tasks.saveAll(List.of(done, unfinished));
        tasks.delete(cancelled);
        assertEquals(frozen, list().get(0));
    }

    @Test
    void focusIsAttributedOnceAtFinishEvenAcrossMultipleMovesAndRollover() throws Exception {
        long first = create("First");
        long second = create("Second");
        Task task = task();
        assign(task, first).andExpect(status().isNoContent());
        focus(task, 17, FocusSessionStatus.COMPLETED);
        assertEquals(0, list().get(0).get("focusMinutes").asInt());
        start(first);
        focus(task, 12, FocusSessionStatus.COMPLETED);
        focus(task, 3, FocusSessionStatus.ABANDONED);
        focus(task, 29, FocusSessionStatus.PAUSED);
        focus(task(), 100, FocusSessionStatus.COMPLETED);
        send(put(ASSIGN, task.getId()), mapper.createObjectNode()).andExpect(status().isBadRequest());
        assign(task, second).andExpect(status().isNoContent());
        focus(task, 31, FocusSessionStatus.COMPLETED);
        JsonNode moved = list();
        assertIds(moved.get(0), "taskIds");
        assertEquals(15, moved.get(0).get("focusMinutes").asInt());
        assign(task, null).andExpect(status().isNoContent());
        assertIds(list().get(1), "taskIds");
        focus(task, 40, FocusSessionStatus.COMPLETED);
        assign(task, first).andExpect(status().isNoContent());
        assign(task, first).andExpect(status().isNoContent());
        focus(task, 8, FocusSessionStatus.COMPLETED);
        close(first, second).andExpect(status().isNoContent());
        start(second);
        focus(task, 9, FocusSessionStatus.COMPLETED);
        JsonNode result = list();
        assertEquals(23, result.get(0).get("focusMinutes").asInt());
        assertEquals(9, result.get(1).get("focusMinutes").asInt());
        assertEquals(1, result.get(1).get("taskIds").size());
    }

    @Test
    void ownerChecksCoverReadsWritesAssignmentsAndRollover() throws Exception {
        long foreign = create("Private");
        Task foreignTask = task();
        start(foreign);
        assign(foreignTask, foreign).andExpect(status().isNoContent());
        focus(foreignTask, 20, FocusSessionStatus.COMPLETED);
        login();
        assertEquals(0, list().size());
        long mine = create("My sprint");
        Task myTask = task();
        start(mine);
        assign(myTask, mine).andExpect(status().isNoContent());
        mvc.perform(post(START, foreign)).andExpect(status().isNotFound());
        send(put(API + "/{id}", foreign), plan("Rename")).andExpect(status().isNotFound());
        assign(foreignTask, mine).andExpect(status().isNotFound());
        assign(foreignTask, null).andExpect(status().isNotFound());
        assign(myTask, foreign).andExpect(status().isNotFound());
        close(mine, foreign).andExpect(status().isNotFound());
        close(foreign, null).andExpect(status().isNotFound());
        JsonNode active = list().get(0);
        assertEquals("ACTIVE", active.get("state").asText());
        assertEquals(0, active.get("focusMinutes").asInt());
        assertIds(active, "taskIds", myTask);
        TestSecurityContextHolder.clearContext();
        mvc.perform(get(API)).andExpect(status().isUnauthorized());
    }

    @Test
    void concurrentStartsHaveExactlyOneWinner() throws Exception {
        long first = create("First"), second = create("Second");
        var auth = TestSecurityContextHolder.getContext().getAuthentication();
        var ready = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var results = List.of(first, second).stream().map(id -> pool.submit(() -> {
                TestSecurityContextHolder.setAuthentication(auth);
                try {
                    ready.await(10, TimeUnit.SECONDS);
                    service.start(id);
                    return true;
                } catch (IllegalArgumentException anotherActive) {
                    return false;
                } finally {
                    TestSecurityContextHolder.clearContext();
                }
            })).toList();
            assertNotEquals(results.get(0).get(15, TimeUnit.SECONDS), results.get(1).get(15, TimeUnit.SECONDS));
        }
        assertEquals(1, list().findValuesAsText("state").stream().filter("ACTIVE"::equals).count());
    }
}

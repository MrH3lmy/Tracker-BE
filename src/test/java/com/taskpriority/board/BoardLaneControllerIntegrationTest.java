package com.taskpriority.board;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.taskpriority.model.Status;
import com.taskpriority.repository.UserRepository;
import com.taskpriority.support.TestAuthSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.test.context.TestSecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static com.taskpriority.model.Status.BACKLOG;
import static com.taskpriority.model.Status.DONE;
import static com.taskpriority.model.Status.IN_PROGRESS;
import static com.taskpriority.model.Status.NOT_STARTED;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local-test")
class BoardLaneControllerIntegrationTest {
    private static final String TASKS = "/api/v1/tasks";
    private static final String BOARDS = "/api/v1/boards";
    private static final String LANES = "/api/v1/board-lanes";
    private static final String MOVE = LANES + "/{id}/move";

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate db;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired BoardProvisioningService provisioning;
    private final Map<Status, Long> columnIds = new EnumMap<>(Status.class);

    @BeforeEach
    void login() throws Exception {
        provisioning.provisionDefaultBoardForUser(TestAuthSupport.loginAsNewUser(users).getId());
        for (JsonNode column : read(mvc.perform(get("/api/v1/board-columns")).andExpect(status().isOk()))) {
            columnIds.put(Status.valueOf(column.path("status").asText()), column.get("id").asLong());
        }
    }

    @Test
    void movesAcrossLanesAndColumnsAndClearsBothLabelsWithoutOverwritingOtherFields() throws Exception {
        long project = project("Web");
        long id = task("Prepare release", BACKLOG);
        long other = task("Other task", IN_PROGRESS);
        send(post(MOVE, id), move(IN_PROGRESS, "EPIC", "  Release   "))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.position").value(1000));
        taskDetails(other).andExpect(jsonPath("$.position").value(2000));
        send(post(MOVE, id), move(IN_PROGRESS, "CATEGORY", "  Testing  ")).andExpect(status().isOk());
        send(post(MOVE, id), move(IN_PROGRESS, "PRIORITY", "important"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.important").value(true));
        send(post(MOVE, id), move(IN_PROGRESS, "PROJECT", String.valueOf(project)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.projectId").value(project))
                .andExpect(jsonPath("$.important").value(true));
        mvc.perform(get(LANES)).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].taskId").value(id)).andExpect(jsonPath("$[0].epic").value("Release"))
                .andExpect(jsonPath("$[0].category").value("Testing"));
        send(post(MOVE, id), move(BACKLOG, "PROJECT", null))
                .andExpect(status().isOk()).andExpect(jsonPath("$.projectId").doesNotExist());
        send(post(MOVE, id), move(BACKLOG, "PRIORITY", "unflagged"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.important").value(false));
        send(post(MOVE, id), move(BACKLOG, "CATEGORY", "  ")).andExpect(status().isOk());
        mvc.perform(get(LANES)).andExpect(jsonPath("$[0].epic").value("Release"))
                .andExpect(jsonPath("$[0].category").doesNotExist());
        send(post(MOVE, id), move(BACKLOG, "EPIC", null)).andExpect(status().isOk());
        mvc.perform(get(LANES)).andExpect(jsonPath("$").isEmpty());
    }

    @Test
    void validatesLaneInputsAndRollsBackMetadataIfParentCannotComplete() throws Exception {
        long id = task("Parent", BACKLOG);
        for (ObjectNode invalid : List.of(move(IN_PROGRESS, "EPIC", "x".repeat(81)),
                move(IN_PROGRESS, "PROJECT", "0"), move(IN_PROGRESS, "PROJECT", "not-a-project"),
                move(IN_PROGRESS, "PRIORITY", "medium"), move(IN_PROGRESS, "UNKNOWN", null),
                move(IN_PROGRESS, null, "value"), move(IN_PROGRESS, null, null).put("position", -1),
                move(IN_PROGRESS, null, null).putNull("boardColumnId"))) {
            send(post(MOVE, id), invalid).andExpect(status().isBadRequest());
        }
        send(post(TASKS + "/{id}/subtasks", id), taskInput("Child", BACKLOG)).andExpect(status().isCreated());
        send(post(MOVE, id), move(DONE, "CATEGORY", "Ship")).andExpect(status().isBadRequest());
        taskDetails(id).andExpect(jsonPath("$.status").value("BACKLOG"));
        mvc.perform(get(LANES)).andExpect(jsonPath("$").isEmpty());
    }

    @Test
    void rejectsOtherUsersTasksBoardsColumnsAndProjectsAndHidesTheirLabels() throws Exception {
        long foreignTask = task("Private", BACKLOG);
        long foreignProject = project("Private");
        long foreignView = create(BOARDS, board("Private"));
        long foreignColumn = columnIds.get(IN_PROGRESS);
        send(post(MOVE, foreignTask), move(IN_PROGRESS, "EPIC", "Private")).andExpect(status().isOk());
        login();
        long id = task("Mine", BACKLOG);
        mvc.perform(get(LANES)).andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
        send(post(MOVE, foreignTask), move(IN_PROGRESS, null, null)).andExpect(status().isNotFound());
        send(post(MOVE, id), move(IN_PROGRESS, "PROJECT", String.valueOf(foreignProject))).andExpect(status().isNotFound());
        send(post(MOVE, id), move(IN_PROGRESS, null, null).put("boardId", foreignView)).andExpect(status().isNotFound());
        send(post(MOVE, id), move(IN_PROGRESS, null, null).put("boardColumnId", foreignColumn)).andExpect(status().isNotFound());
        taskDetails(id).andExpect(jsonPath("$.status").value("BACKLOG"));
        TestSecurityContextHolder.clearContext();
        mvc.perform(get(LANES)).andExpect(status().isUnauthorized());
        send(post(MOVE, id), move(IN_PROGRESS, null, null)).andExpect(status().isUnauthorized());
    }

    @Test
    void projectMovesRespectBothDependencyDirectionsAndSavedScopeAtBothEnds() throws Exception {
        long project = project("Release");
        long view = create(BOARDS, board("Release", project));
        long first = task("First", BACKLOG);
        long second = task("Second", BACKLOG);
        ObjectNode moveIntoProject = move(IN_PROGRESS, "PROJECT", String.valueOf(project));
        send(post(MOVE, first), moveIntoProject.deepCopy().put("boardId", view)).andExpect(status().isBadRequest());
        send(post(MOVE, first), moveIntoProject).andExpect(status().isOk());
        send(post(MOVE, first), move(BACKLOG, "PROJECT", null).put("boardId", view)).andExpect(status().isBadRequest());
        send(post(MOVE, second), moveIntoProject).andExpect(status().isOk());
        send(post(TASKS + "/{id}/dependencies", first), mapper.createObjectNode().put("blocksTaskId", second))
                .andExpect(status().isOk());
        for (long endpoint : List.of(first, second)) {
            send(post(MOVE, endpoint), move(BACKLOG, "PROJECT", null)).andExpect(status().isBadRequest());
            send(patch(TASKS + "/{id}/project", endpoint), mapper.createObjectNode().putNull("projectId"))
                    .andExpect(status().isBadRequest());
            taskDetails(endpoint).andExpect(jsonPath("$.projectId").value(project))
                    .andExpect(jsonPath("$.status").value("IN_PROGRESS"));
        }
        send(post(MOVE, first), moveIntoProject.put("boardId", view)).andExpect(status().isOk());

        // A legacy project reassignment could have left an existing dependency across projects.
        db.update("update tasks set project_id = null where id = ?", second);
        send(post(MOVE, first), move(BACKLOG, "PROJECT", String.valueOf(project("Another"))))
                .andExpect(status().isBadRequest());
        taskDetails(first).andExpect(jsonPath("$.projectId").value(project))
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"));
        mvc.perform(delete(TASKS + "/{id}/dependencies/{blockedBy}", first, second)).andExpect(status().isOk());
    }

    @Test
    void rejectsFractionalOrOutOfBoundsLimitsAndAllowsClearingAnExistingLimit() throws Exception {
        ObjectNode body = board("Limit");
        ObjectNode column = column(body, IN_PROGRESS);
        for (int invalid : List.of(-1, 0, 10000)) {
            column.put("wipLimit", invalid);
            send(post(BOARDS), body).andExpect(status().isBadRequest());
        }
        column.put("wipLimit", 1.5);
        send(post(BOARDS), body).andExpect(status().isBadRequest());
        column.put("wipLimit", 9999);
        long id = create(BOARDS, body);
        mvc.perform(get(BOARDS)).andExpect(jsonPath("$[0].columns[2].wipLimit").value(9999));
        column.putNull("wipLimit");
        send(put(BOARDS + "/{id}", id), body).andExpect(status().isOk());
        mvc.perform(get(BOARDS)).andExpect(jsonPath("$[0].columns[2].wipLimit").doesNotExist());
    }

    @Test
    void appliesTheFullOverlappingScopeToLaneAndLegacyMovesButAllowsReorderingWithinIt() throws Exception {
        long api = project("API");
        long web = project("Web");
        long all = create(BOARDS, board("All"));
        ObjectNode scoped = board("Release", api, web);
        column(scoped, IN_PROGRESS).put("name", "Building").put("wipLimit", 1);
        long release = create(BOARDS, scoped);
        long inApi = task("API task", BACKLOG);
        long inWeb = task("Web task", BACKLOG);
        long outside = task("No project", BACKLOG);
        send(post(MOVE, inApi), move(IN_PROGRESS, "PROJECT", String.valueOf(api))).andExpect(status().isOk());
        send(post(MOVE, inWeb), move(BACKLOG, "PROJECT", String.valueOf(web))).andExpect(status().isOk());
        send(post(MOVE, inWeb), move(IN_PROGRESS, "EPIC", "Priority").put("boardId", all))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message")
                        .value("WIP limit reached for \"Building\" on \"Release\" (1). Move a task out first."));
        mvc.perform(get(LANES)).andExpect(jsonPath("$").isEmpty());
        send(patch(TASKS + "/{id}/move", inWeb), mapper.createObjectNode().put("boardColumnId", columnIds.get(IN_PROGRESS)))
                .andExpect(status().isBadRequest());
        taskDetails(inWeb).andExpect(jsonPath("$.status").value("BACKLOG"));
        send(post(MOVE, outside), move(IN_PROGRESS, null, null)).andExpect(status().isOk());
        send(post(MOVE, outside), move(IN_PROGRESS, "PROJECT", String.valueOf(web))).andExpect(status().isBadRequest());
        send(patch(TASKS + "/{id}/project", outside), mapper.createObjectNode().put("projectId", web))
                .andExpect(status().isBadRequest());
        send(post(MOVE, inApi), move(IN_PROGRESS, "PROJECT", String.valueOf(web)).put("boardId", release))
                .andExpect(status().isOk()).andExpect(jsonPath("$.projectId").value(web));
        send(post(MOVE, inApi), move(IN_PROGRESS, null, null).put("boardId", release).put("position", 1))
                .andExpect(status().isOk()).andExpect(jsonPath("$.position").value(2000));
        send(post(MOVE, inApi), move(BACKLOG, null, null)).andExpect(status().isOk());
        send(post(MOVE, inWeb), move(IN_PROGRESS, null, null)).andExpect(status().isOk());
    }

    @Test
    void groupedLimitCountsEveryMappedStatusAcrossOverlappingBoardsAndAllowsMovesWithinTheGroup() throws Exception {
        long all = create(BOARDS, board("All"));
        long api = project("API");
        long web = project("Web");
        ObjectNode scoped = board("Delivery", api, web);
        scoped.putArray("columns").addObject().put("name", "Active").put("status", "IN_PROGRESS").put("wipLimit", 1)
                .putArray("additionalStatuses").add("NOT_STARTED");
        long delivery = create(BOARDS, scoped);
        long first = task("First", NOT_STARTED);
        long outside = task("Not on this board", IN_PROGRESS);
        long second = task("Second", BACKLOG);
        send(post(MOVE, first), move(NOT_STARTED, "PROJECT", String.valueOf(api))).andExpect(status().isOk());
        send(post(MOVE, second), move(BACKLOG, "PROJECT", String.valueOf(web))).andExpect(status().isOk());
        send(post(MOVE, second), move(IN_PROGRESS, "EPIC", "Will roll back").put("boardId", all))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message")
                        .value("WIP limit reached for \"Active\" on \"Delivery\" (1). Move a task out first."));
        mvc.perform(get(LANES)).andExpect(jsonPath("$").isEmpty());
        taskDetails(second).andExpect(jsonPath("$.status").value("BACKLOG"));

        send(post(MOVE, first), move(IN_PROGRESS, "PROJECT", String.valueOf(web)).put("boardId", delivery))
                .andExpect(status().isOk()).andExpect(jsonPath("$.projectId").value(web))
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"));
        send(patch(TASKS + "/{id}/project", outside), mapper.createObjectNode().put("projectId", api))
                .andExpect(status().isBadRequest());
        send(put(TASKS + "/{id}", second), taskInput("Second", NOT_STARTED)).andExpect(status().isBadRequest());
        mvc.perform(patch(TASKS + "/{id}/status", first).param("status", "NOT_STARTED")).andExpect(status().isOk());
        send(post(MOVE, first), move(BACKLOG, null, null)).andExpect(status().isOk());
        send(post(MOVE, second), move(IN_PROGRESS, "EPIC", "Release").put("boardId", delivery))
                .andExpect(status().isOk()).andExpect(jsonPath("$.position").value(1000));
    }

    @Test
    void enteringAnyStatusInAFullSharedColumnIsBlockedEvenOnLegacyCreationAndCompletion() throws Exception {
        long candidate = task("Candidate", BACKLOG);
        long active = task("Active", IN_PROGRESS);
        ObjectNode body = board("Global");
        body.putArray("columns").addObject().put("name", "Started").put("status", "IN_PROGRESS").put("wipLimit", 1)
                .putArray("additionalStatuses").add("DONE").add("NOT_STARTED");
        create(BOARDS, body);
        send(post(TASKS), taskInput("Start", NOT_STARTED)).andExpect(status().isBadRequest());
        mvc.perform(patch(TASKS + "/{id}/complete", candidate)).andExpect(status().isBadRequest());
        mvc.perform(patch(TASKS + "/{id}/complete", active)).andExpect(status().isOk());
        taskDetails(active).andExpect(jsonPath("$.status").value("DONE"));
        send(post(TASKS), taskInput("Start", IN_PROGRESS)).andExpect(status().isBadRequest());
        taskDetails(candidate).andExpect(jsonPath("$.status").value("BACKLOG"));
    }

    @Test
    void normalCreationUpdatesAndCompletionCannotBypassLimitsButEditsRemainPossible() throws Exception {
        long id = task("Candidate", BACKLOG);
        long active = task("Current", IN_PROGRESS);
        task("Finished", DONE);
        ObjectNode body = board("Global");
        column(body, IN_PROGRESS).put("wipLimit", 1);
        column(body, DONE).put("wipLimit", 1);
        create(BOARDS, body);
        send(post(TASKS), taskInput("New", IN_PROGRESS)).andExpect(status().isBadRequest());
        send(put(TASKS + "/{id}", id), taskInput("Attempted edit", IN_PROGRESS)).andExpect(status().isBadRequest());
        mvc.perform(patch(TASKS + "/{id}/status", id).param("status", "IN_PROGRESS")).andExpect(status().isBadRequest());
        mvc.perform(patch(TASKS + "/{id}/complete", id)).andExpect(status().isBadRequest());
        taskDetails(id).andExpect(jsonPath("$.title").value("Candidate")).andExpect(jsonPath("$.status").value("BACKLOG"));
        send(put(TASKS + "/{id}", active), taskInput("Edited", IN_PROGRESS))
                .andExpect(status().isOk()).andExpect(jsonPath("$.title").value("Edited"));
    }

    @Test
    void twoSimultaneousMovesCannotClaimTheSameLastSlot() throws Exception {
        long first = task("One", BACKLOG);
        long second = task("Two", BACKLOG);
        ObjectNode body = board("Global");
        column(body, IN_PROGRESS).put("wipLimit", 1);
        create(BOARDS, body);
        Authentication login = TestSecurityContextHolder.getContext().getAuthentication();
        CyclicBarrier barrier = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(() -> attempt(login, barrier, post(MOVE, first)));
            var b = pool.submit(() -> attempt(login, barrier, patch(TASKS + "/{id}/move", second)));
            List<Integer> statuses = List.of(a.get(20, TimeUnit.SECONDS), b.get(20, TimeUnit.SECONDS));
            assertEquals(List.of(200, 400), statuses.stream().sorted().toList());
        }
        mvc.perform(get(TASKS).param("status", "IN_PROGRESS")).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));
    }

    private int attempt(Authentication auth, CyclicBarrier barrier, MockHttpServletRequestBuilder request) throws Exception {
        TestSecurityContextHolder.setAuthentication(auth);
        try {
            barrier.await(10, TimeUnit.SECONDS);
            ObjectNode body = mapper.createObjectNode().put("boardColumnId", columnIds.get(IN_PROGRESS)).put("position", 0);
            return send(request, body).andReturn().getResponse().getStatus();
        } finally {
            TestSecurityContextHolder.clearContext();
        }
    }

    private ObjectNode board(String name, long... projects) {
        ObjectNode body = mapper.createObjectNode().put("name", name);
        ArrayNode ids = body.putArray("projectIds");
        for (long project : projects) ids.add(project);
        ArrayNode columns = body.putArray("columns");
        for (Status status : Status.values()) columns.addObject().put("name", status.name()).put("status", status.name());
        return body;
    }

    private ObjectNode column(ObjectNode board, Status status) {
        return (ObjectNode) board.path("columns").get(status.ordinal());
    }

    private ObjectNode move(Status status, String lane, String value) {
        return mapper.createObjectNode().put("boardColumnId", columnIds.get(status)).put("position", 0)
                .put("lane", lane).put("value", value);
    }

    private ResultActions send(MockHttpServletRequestBuilder request, ObjectNode body) throws Exception {
        return mvc.perform(request.contentType(APPLICATION_JSON).content(body.toString()));
    }

    private JsonNode read(ResultActions result) throws Exception {
        return mapper.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private long create(String path, ObjectNode body) throws Exception {
        return read(send(post(path), body).andExpect(status().isCreated())).get("id").asLong();
    }

    private long project(String name) throws Exception {
        return create("/api/v1/projects", mapper.createObjectNode().put("name", name));
    }

    private ObjectNode taskInput(String name, Status status) {
        return mapper.createObjectNode().put("title", name).put("status", status.name());
    }

    private long task(String name, Status status) throws Exception {
        return create(TASKS, taskInput(name, status));
    }

    private ResultActions taskDetails(long id) throws Exception {
        return mvc.perform(get(TASKS + "/{id}", id)).andExpect(status().isOk());
    }
}

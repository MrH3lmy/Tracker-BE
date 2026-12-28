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
import org.springframework.security.test.context.TestSecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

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
class BoardViewControllerIntegrationTest {
    private static final String BOARDS = "/api/v1/boards";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired BoardProvisioningService provisioning;
    private Long userId;

    @BeforeEach
    void login() {
        userId = TestAuthSupport.loginAsNewUser(users).getId();
    }

    private ObjectNode input(String name, long... ids) {
        ObjectNode body = mapper.createObjectNode().put("name", name);
        ArrayNode projects = body.putArray("projectIds");
        for (long id : ids) projects.add(id);
        ArrayNode columns = body.putArray("columns");
        for (Status status : Status.values()) {
            columns.addObject().put("name", status.name()).put("status", status.name());
        }
        return body;
    }

    private ResultActions send(MockHttpServletRequestBuilder request, JsonNode body) throws Exception {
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

    private JsonNode list() throws Exception {
        return read(mvc.perform(get(BOARDS)).andExpect(status().isOk()));
    }

    @Test
    void roundTripsIndependentLayoutsAndScopesAndPreservesFavoriteOnEdit() throws Exception {
        long first = project("API");
        long second = project("Website");
        long all = create(BOARDS, input("All"));
        long scoped = create(BOARDS, input("Website", second));
        assertEquals(second, list().get(1).path("projectIds").get(0).asLong());
        send(patch(BOARDS + "/{id}/favorite", scoped), mapper.createObjectNode().put("favorite", true))
                .andExpect(status().isOk()).andExpect(jsonPath("$.favorite").value(true));

        ObjectNode edited = input("  Release  ", second, first);
        ArrayNode columns = (ArrayNode) edited.get("columns");
        ObjectNode firstColumn = (ObjectNode) columns.remove(2);
        columns.insert(0, firstColumn.put("name", "Building"));
        JsonNode response = read(send(put(BOARDS + "/{id}", scoped), edited)
                .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Release"))
                .andExpect(jsonPath("$.favorite").value(true)));
        JsonNode saved = list();
        assertEquals(2, saved.size());
        assertEquals(response, saved.get(0));
        assertEquals(columns, saved.get(0).get("columns"));
        assertEquals(second, saved.get(0).get("projectIds").get(0).asLong());
        assertEquals(first, saved.get(0).get("projectIds").get(1).asLong());
        assertEquals(all, saved.get(1).get("id").asLong());
        assertEquals(0, saved.get(1).get("projectIds").size());
        assertEquals(input("All").get("columns"), saved.get(1).get("columns"));

        send(patch(BOARDS + "/{id}/favorite", scoped), mapper.createObjectNode().put("favorite", false))
                .andExpect(status().isOk()).andExpect(jsonPath("$.favorite").value(false));
        assertEquals(all, list().get(0).get("id").asLong());
    }

    @Test
    void roundTripsGroupedStatusesAndRemovingAPopulatedColumnLeavesTaskRecordsUntouched() throws Exception {
        provisioning.provisionDefaultBoardForUser(userId);
        long task = create("/api/v1/tasks", mapper.createObjectNode().put("title", "Test feature").put("status", "IN_PROGRESS"));
        long board = create(BOARDS, input("Original"));
        ObjectNode grouped = input("Delivery");
        ArrayNode columns = grouped.putArray("columns");
        columns.addObject().put("name", "Building").put("status", "IN_PROGRESS").put("wipLimit", 2)
                .putArray("additionalStatuses").add("WAITING").add("BLOCKED");
        columns.addObject().put("name", "Released").put("status", "DONE");
        send(put(BOARDS + "/{id}", board), grouped).andExpect(status().isOk());
        assertEquals(columns, list().get(0).get("columns"));

        JsonNode before = read(mvc.perform(get("/api/v1/tasks/{id}", task)).andExpect(status().isOk()));
        columns.remove(0);
        send(put(BOARDS + "/{id}", board), grouped).andExpect(status().isOk());
        assertEquals(columns, list().get(0).get("columns"));
        JsonNode after = read(mvc.perform(get("/api/v1/tasks/{id}", task)).andExpect(status().isOk()));
        assertEquals("IN_PROGRESS", after.get("status").asText());
        assertEquals(before.get("boardColumnId"), after.get("boardColumnId"));
        assertEquals(before.get("position"), after.get("position"));

        columns.addObject().put("name", "Review").put("status", "WAITING")
                .putArray("additionalStatuses").add("IN_PROGRESS");
        send(put(BOARDS + "/{id}", board), grouped).andExpect(status().isOk());
        assertEquals(columns, list().get(0).get("columns"));
    }

    @Test
    void rejectsAmbiguousAndInvalidStatusMappingsWithoutOverwritingSavedLayout() throws Exception {
        long board = create(BOARDS, input("Original"));
        ObjectNode grouped = input("Invalid");
        ArrayNode columns = grouped.putArray("columns");
        ObjectNode first = columns.addObject().put("name", "Testing").put("status", "IN_PROGRESS");
        columns.addObject().put("name", "Released").put("status", "DONE");
        first.putArray("additionalStatuses").add("BLOCKED").add("BLOCKED");
        invalid(grouped);
        first.putArray("additionalStatuses").add("IN_PROGRESS");
        invalid(grouped);
        first.putArray("additionalStatuses").add("UNKNOWN");
        invalid(grouped);
        first.putArray("additionalStatuses").addNull();
        invalid(grouped);
        first.putArray("additionalStatuses").add("DONE");
        send(put(BOARDS + "/{id}", board), grouped).andExpect(status().isBadRequest());
        assertEquals(input("Original").get("columns"), list().get(0).get("columns"));
    }

    @Test
    void deletingAViewLeavesWorkflowColumnsAndTaskIntact() throws Exception {
        provisioning.provisionDefaultBoardForUser(userId);
        JsonNode before = read(mvc.perform(get("/api/v1/board-columns")).andExpect(status().isOk()));
        assertEquals(7, before.size());
        JsonNode task = read(send(post("/api/v1/tasks"), mapper.createObjectNode()
                .put("title", "Ship").put("status", "IN_PROGRESS")).andExpect(status().isCreated()));
        long id = create(BOARDS, input("Side project"));
        create(BOARDS, input("Everything"));
        mvc.perform(delete(BOARDS + "/{id}", id)).andExpect(status().isNoContent());
        assertEquals(1, list().size());
        assertEquals(before, read(mvc.perform(get("/api/v1/board-columns")).andExpect(status().isOk())));
        JsonNode tasks = read(mvc.perform(get("/api/v1/tasks")).andExpect(status().isOk()));
        assertEquals(1, tasks.size());
        assertEquals(task.get("id"), tasks.get(0).get("id"));
        assertEquals(before.get(2).get("id"), tasks.get(0).get("boardColumnId"));
    }

    @Test
    void deletedProjectCannotTurnAScopedBoardIntoAllProjects() throws Exception {
        long project = project("Will be deleted");
        long id = create(BOARDS, input("Client", project));
        mvc.perform(delete("/api/v1/projects/{id}", project)).andExpect(status().isNoContent());
        JsonNode ids = list().get(0).get("projectIds");
        assertEquals(1, ids.size());
        assertEquals(project, ids.get(0).asLong());
        send(put(BOARDS + "/{id}", id), input("Missing", project)).andExpect(status().isNotFound());
        send(put(BOARDS + "/{id}", id), input("Explicitly all")).andExpect(status().isOk());
        assertEquals(0, list().get(0).get("projectIds").size());
    }

    @Test
    void rejectsAccessToAnotherUsersBoardAndMixedOwnershipScopes() throws Exception {
        long foreignProject = project("Private");
        long foreignBoard = create(BOARDS, input("Private", foreignProject));
        TestAuthSupport.loginAsNewUser(users);
        assertEquals(0, list().size());
        long mine = project("Mine");
        long myBoard = create(BOARDS, input("Mine", mine));
        send(post(BOARDS), input("Mixed", mine, foreignProject)).andExpect(status().isNotFound());
        send(put(BOARDS + "/{id}", myBoard), input("Mixed", mine, foreignProject)).andExpect(status().isNotFound());
        send(put(BOARDS + "/{id}", foreignBoard), input("Changed")).andExpect(status().isNotFound());
        send(patch(BOARDS + "/{id}/favorite", foreignBoard), mapper.createObjectNode().put("favorite", true))
                .andExpect(status().isNotFound());
        mvc.perform(delete(BOARDS + "/{id}", foreignBoard)).andExpect(status().isNotFound());
        assertEquals(1, list().size());
        assertEquals("Mine", list().get(0).get("name").asText());
    }

    @Test
    void rejectsInvalidNamesProjectsAndColumnsWithoutSavingPartialLayouts() throws Exception {
        long id = project("Owned");
        invalid(input("   "));
        invalid(input("b".repeat(81)));
        invalid(input("Duplicate", id, id));
        invalid(input("Invalid", -1));
        invalid(input("Missing scope").putNull("projectIds"));
        invalid(input("Missing columns").putNull("columns"));
        ObjectNode layout = input("Example");
        ArrayNode columns = (ArrayNode) layout.get("columns");
        ObjectNode first = (ObjectNode) columns.get(0);
        first.put("name", " ");
        invalid(layout);
        first.put("name", "c".repeat(41));
        invalid(layout);
        first.put("name", "Queue").put("status", "DONE");
        invalid(layout);
        first.put("status", "UNKNOWN");
        invalid(layout);
        columns.removeAll();
        invalid(layout);
        columns.addNull();
        invalid(layout);
        assertEquals(0, list().size());
    }

    private void invalid(ObjectNode body) throws Exception {
        send(post(BOARDS), body).andExpect(status().isBadRequest()).andExpect(jsonPath("$.status").value(400));
    }

    @Test
    void rejectsMalformedInputAndRequiresExplicitFavorite() throws Exception {
        long id = create(BOARDS, input("Board"));
        send(patch(BOARDS + "/{id}/favorite", id), mapper.createObjectNode()).andExpect(status().isBadRequest());
        mvc.perform(put(BOARDS + "/{id}", id).contentType(APPLICATION_JSON).content("{"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.status").value(400));
        assertEquals("Board", list().get(0).get("name").asText());
    }

    @Test
    void requiresAuthentication() throws Exception {
        TestSecurityContextHolder.clearContext();
        mvc.perform(get(BOARDS)).andExpect(status().isUnauthorized());
    }
}

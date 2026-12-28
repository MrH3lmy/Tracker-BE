package com.taskpriority.favorites;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.taskpriority.model.Project;
import com.taskpriority.model.SavedBoardView;
import com.taskpriority.model.Status;
import com.taskpriority.repository.ProjectRepository;
import com.taskpriority.repository.SavedBoardViewRepository;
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

import java.util.Arrays;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local-test")
class FavoriteControllerIntegrationTest {
    private static final String API = "/api/v1/favorites";
    private static final String PROJECT = API + "/projects/{id}";
    private static final String SEARCHES = API + "/searches";
    private static final String BOARD_SEARCHES = API + "/board-searches";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired UserRepository users;
    @Autowired ProjectRepository projects;
    @Autowired SavedBoardViewRepository boards;
    @Autowired FavoriteRepository favorites;
    private Long userId;

    @BeforeEach
    void login() {
        userId = TestAuthSupport.loginAsNewUser(users).getId();
    }

    private Project project() {
        var project = new Project("Website");
        project.setUserId(userId);
        project.setOwnerUserId(userId);
        return projects.save(project);
    }

    private SavedBoardView board(boolean favorite) {
        var columns = Arrays.stream(Status.values()).map(s -> new SavedBoardView.DisplayColumn(s.name(), s)).toList();
        var board = new SavedBoardView(userId, "Release", new SavedBoardView.Layout(List.of(), columns));
        board.setFavorite(favorite);
        return boards.save(board);
    }

    private JsonNode read(ResultActions request) throws Exception {
        return mapper.readTree(request.andReturn().getResponse().getContentAsString());
    }

    private JsonNode list() throws Exception {
        return read(mvc.perform(get(API)).andExpect(status().isOk()));
    }

    private ResultActions setProject(Project project, boolean favorite) throws Exception {
        return mvc.perform(put(PROJECT, project.getId()).contentType(APPLICATION_JSON)
                .content(mapper.createObjectNode().put("favorite", favorite).toString()));
    }

    private JsonNode pin(String query) throws Exception {
        return read(mvc.perform(post(SEARCHES).contentType(APPLICATION_JSON)
                .content(mapper.createObjectNode().put("query", query).toString())).andExpect(status().isCreated()));
    }

    @Test
    void combinesExistingBoardStarsWithCurrentProjectNamesAndSearches() throws Exception {
        var pinned = board(true);
        board(false);
        var project = project();
        setProject(project, true).andExpect(status().isNoContent());
        setProject(project, true).andExpect(status().isNoContent());
        var search = pin("  status:open & #release  ");
        assertEquals("SEARCH", search.get("kind").asText());
        assertEquals("status:open & #release", search.get("query").asText());
        assertEquals(search.get("query"), search.get("label"));
        assertEquals(search, pin("status:open & #release"));

        project.setName("New website");
        projects.save(project);
        JsonNode result = list();
        assertEquals(3, result.size());
        assertEquals("BOARD", result.get(0).get("kind").asText());
        assertEquals(pinned.getId(), result.get(0).get("id").asLong());
        assertEquals("Release", result.get(0).get("label").asText());
        assertEquals("PROJECT", result.get(1).get("kind").asText());
        assertEquals(project.getId(), result.get(1).get("id").asLong());
        assertEquals("New website", result.get(1).get("label").asText());
        assertFalse(result.get(1).has("query"));
        assertEquals(search, result.get(2));

        mvc.perform(patch("/api/v1/boards/{id}/favorite", pinned.getId()).contentType(APPLICATION_JSON)
                .content("{\"favorite\":false}")).andExpect(status().isOk());
        setProject(project, false).andExpect(status().isNoContent());
        setProject(project, false).andExpect(status().isNoContent());
        assertEquals(1, list().size());
        mvc.perform(delete(SEARCHES + "/{id}", search.get("id").asLong())).andExpect(status().isNoContent());
        assertEquals(0, list().size());
    }

    @Test
    void deletingAProjectOrBoardRemovesItsPinAndSearchRemovalCannotDeleteAProjectPin() throws Exception {
        var board = board(true);
        var project = project();
        setProject(project, true).andExpect(status().isNoContent());
        Long pinId = favorites.findByUserIdAndProjectId(userId, project.getId()).orElseThrow().id;
        mvc.perform(delete(SEARCHES + "/{id}", pinId)).andExpect(status().isNotFound());
        assertEquals(2, list().size());
        mvc.perform(delete("/api/v1/boards/{id}", board.getId())).andExpect(status().isNoContent());
        mvc.perform(delete("/api/v1/projects/{id}", project.getId())).andExpect(status().isNoContent());
        assertEquals(0, list().size());
        assertTrue(favorites.findById(pinId).isEmpty());
        setProject(project, true).andExpect(status().isNotFound());
    }

    @Test
    void accountPrivateFavoritesAndIdenticalSearchesAreIndependent() throws Exception {
        var foreignProject = project();
        board(true);
        setProject(foreignProject, true).andExpect(status().isNoContent());
        var foreignSearch = pin("Planning");
        login();
        assertEquals(0, list().size());
        setProject(foreignProject, true).andExpect(status().isNotFound());
        setProject(foreignProject, false).andExpect(status().isNotFound());
        mvc.perform(delete(SEARCHES + "/{id}", foreignSearch.get("id").asLong())).andExpect(status().isNotFound());
        var mySearch = pin("Planning");
        assertNotEquals(foreignSearch.get("id"), mySearch.get("id"));
        assertEquals(1, list().size());
        assertEquals(mySearch, list().get(0));
        TestSecurityContextHolder.clearContext();
        mvc.perform(get(API)).andExpect(status().isUnauthorized());
    }

    @Test
    void acceptsOnlyTextQueriesAndBooleanProjectToggles() throws Exception {
        var project = project();
        for (String body : List.of("{}", "null", "{\"query\":12}", "{\"query\":\"  \"}",
                "{\"query\":\"search\",\"url\":\"https://example.org\"}",
                mapper.createObjectNode().put("query", "x".repeat(501)).toString())) {
            mvc.perform(post(SEARCHES).contentType(APPLICATION_JSON).content(body)).andExpect(status().isBadRequest());
        }
        for (String body : List.of("{}", "{\"favorite\":null}", "{\"favorite\":\"true\"}")) {
            mvc.perform(put(PROJECT, project.getId()).contentType(APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        assertEquals(0, list().size());
        var lower = pin("x".repeat(500));
        assertNotEquals(lower.get("id"), pin("X".repeat(500)).get("id"));
    }

    private ResultActions saveBoardSearch(String label, JsonNode filters) throws Exception {
        var body = mapper.createObjectNode().put("label", label);
        body.set("filters", filters);
        return mvc.perform(post(BOARD_SEARCHES).contentType(APPLICATION_JSON).content(body.toString()));
    }

    @Test
    void savesCombinedBoardFiltersWithoutChangingBoardStarOrGlobalSearch() throws Exception {
        var board = board(true);
        var project = project();
        var sprint = read(mvc.perform(post("/api/v1/sprints").contentType(APPLICATION_JSON)
                .content("""
                        {"name":"Ship","startDate":"2026-01-03","endDate":"2026-01-10"}
                        """)).andExpect(status().isCreated()));
        var global = pin("#launch & QA");
        var filters = mapper.createObjectNode().put("board", board.getId().toString())
                .put("project", project.getId().toString()).put("status", "IN_PROGRESS")
                .put("priority", "important").put("tag", "launch").put("q", "#launch & QA")
                .put("group", "CATEGORY").put("focus", "work").put("sprint", sprint.get("id").asText());
        var saved = read(saveBoardSearch(" Launch week ", filters).andExpect(status().isCreated()));
        assertEquals("BOARD_SEARCH", saved.get("kind").asText());
        assertEquals("Launch week", saved.get("label").asText());
        assertEquals(filters, saved.get("filters"));
        assertEquals(saved, read(saveBoardSearch("Launch week", filters).andExpect(status().isCreated())));
        assertEquals(3, list().size());
        assertEquals(saved, list().get(2));
        saveBoardSearch("LAUNCH WEEK", filters.put("tag", "other")).andExpect(status().isBadRequest());
        mvc.perform(delete(BOARD_SEARCHES + "/{id}", saved.get("id").asLong())).andExpect(status().isNoContent());
        assertEquals(2, list().size());
        assertEquals(global, list().get(1));
    }

    @Test
    void refusesConflictingNamesEvenWhenAnotherSearchHasTheRequestedFilters() throws Exception {
        var first = mapper.createObjectNode().put("tag", "one");
        var second = mapper.createObjectNode().put("tag", "two");
        var existing = read(saveBoardSearch("First", first).andExpect(status().isCreated()));
        saveBoardSearch("Second", second).andExpect(status().isCreated());
        saveBoardSearch("second", first).andExpect(status().isBadRequest());
        saveBoardSearch("first", second).andExpect(status().isBadRequest());
        assertEquals(existing, read(saveBoardSearch("Other", first).andExpect(status().isCreated())));
        assertEquals(2, list().size());
    }

    @Test
    void boardSearchesArePrivateAndRejectReferencesToAnotherAccount() throws Exception {
        var foreignBoard = board(false);
        var foreignProject = project();
        var sprint = read(mvc.perform(post("/api/v1/sprints").contentType(APPLICATION_JSON)
                .content("""
                        {"name":"Private","startDate":"2026-01-03","endDate":"2026-01-10"}
                        """)).andExpect(status().isCreated()));
        var search = read(saveBoardSearch("Private", mapper.createObjectNode().put("q", "secret"))
                .andExpect(status().isCreated()));
        login();
        assertEquals(0, list().size());
        mvc.perform(delete(BOARD_SEARCHES + "/{id}", search.get("id").asLong())).andExpect(status().isNotFound());
        saveBoardSearch("Private", mapper.createObjectNode().put("q", "hello").put("board", foreignBoard.getId().toString()))
                .andExpect(status().isNotFound());
        saveBoardSearch("Private", mapper.createObjectNode().put("project", foreignProject.getId().toString()))
                .andExpect(status().isNotFound());
        saveBoardSearch("Private", mapper.createObjectNode().put("sprint", sprint.get("id").asText()))
                .andExpect(status().isNotFound());
        saveBoardSearch("Private", mapper.createObjectNode().put("q", "secret")).andExpect(status().isCreated());
        assertEquals(1, list().size());
    }

    @Test
    void removingAScopeNeverBroadensAPinnedSearch() throws Exception {
        var board = board(false);
        var project = project();
        saveBoardSearch("Target", mapper.createObjectNode().put("board", board.getId().toString())
                .put("priority", "important")).andExpect(status().isCreated());
        saveBoardSearch("Website", mapper.createObjectNode().put("project", project.getId().toString()))
                .andExpect(status().isCreated());
        var all = read(saveBoardSearch("No project", mapper.createObjectNode().put("project", "none"))
                .andExpect(status().isCreated()));
        assertEquals(3, list().size());
        mvc.perform(delete("/api/v1/boards/{id}", board.getId())).andExpect(status().isNoContent());
        assertEquals(2, list().size());
        mvc.perform(delete("/api/v1/projects/{id}", project.getId())).andExpect(status().isNoContent());
        assertEquals(1, list().size());
        assertEquals(all, list().get(0));
    }

    @Test
    void rejectsInvalidFiltersAndArbitraryDestinations() throws Exception {
        for (var filters : List.of("{}", "null", "[]", "{\"status\":\"SOMEDAY\"}", "{\"project\":0}",
                "{\"project\":\"0\"}", "{\"board\":\"1\"}", "{\"group\":\"UNKNOWN\"}", "{\"tag\":null}",
                "{\"q\":\" \"}", "{\"q\":\"test\",\"card\":\"7\"}", "{\"url\":\"https://example.org\"}")) {
            saveBoardSearch("Test", mapper.readTree(filters)).andExpect(status().isBadRequest());
        }
        saveBoardSearch("   ", mapper.createObjectNode().put("focus", "work")).andExpect(status().isBadRequest());
        saveBoardSearch("x".repeat(81), mapper.createObjectNode().put("q", "test")).andExpect(status().isBadRequest());
        assertEquals(0, list().size());
    }
}

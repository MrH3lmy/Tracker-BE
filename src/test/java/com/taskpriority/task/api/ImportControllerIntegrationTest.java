package com.taskpriority.task.api;

import com.taskpriority.board.BoardProvisioningService;
import com.taskpriority.model.Project;
import com.taskpriority.model.SavedBoardView;
import com.taskpriority.model.Status;
import com.taskpriority.model.Task;
import com.taskpriority.repository.BoardColumnRepository;
import com.taskpriority.repository.ProjectRepository;
import com.taskpriority.repository.SavedBoardViewRepository;
import com.taskpriority.repository.TaskRepository;
import com.taskpriority.repository.UserRepository;
import com.taskpriority.support.TestAuthSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.test.context.TestSecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Arrays;
import java.util.List;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** CSV reports invalid rows separately. JSON validation and WIP failures reject the whole batch. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("local-test")
class ImportControllerIntegrationTest {
    @Autowired MockMvc mockMvc;
    @Autowired UserRepository userRepository;
    @Autowired SavedBoardViewRepository views;
    @Autowired ProjectRepository projects;
    @Autowired TaskRepository tasks;
    @Autowired BoardProvisioningService provisioning;
    @Autowired BoardColumnRepository columns;
    private Long owner;

    @BeforeEach
    void loginTestUser() {
        owner = TestAuthSupport.loginAsNewUser(userRepository).getId();
    }

    @Test
    void tasksImportReportsHeaderMismatchAsValidationErrorNotHttpError() throws Exception {
        mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.TEXT_PLAIN)
                        .content("title,description\nOnly two columns,d"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.importedCount").value(0))
                .andExpect(jsonPath("$.skippedCount").value(0))
                .andExpect(jsonPath("$.validationErrors[0]").value(containsString("CSV columns must exactly match")));
    }

    @Test
    void tasksImportReportsMissingHeaderAsValidationError() throws Exception {
        // Send whitespace so the request reaches the CSV parser's missing-header branch.
        mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.TEXT_PLAIN).content(" "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.importedCount").value(0))
                .andExpect(jsonPath("$.validationErrors[0]").value(containsString("CSV header is required")));
    }

    @Test
    void tasksImportSkipsRowsWithInvalidEnumValuesButImportsValidOnes() throws Exception {
        String csv = """
                title,description,dueDate,status,important,area,effort
                Valid task,desc,2026-05-01,BACKLOG,true,WORK,MEDIUM
                Bad status task,desc,2026-05-01,NOT_A_STATUS,true,WORK,MEDIUM
                Bad area task,desc,2026-05-01,BACKLOG,true,NOT_AN_AREA,MEDIUM
                ,desc,2026-05-01,BACKLOG,true,WORK,MEDIUM
                """;

        mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.TEXT_PLAIN).content(csv))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.importedCount").value(1))
                .andExpect(jsonPath("$.skippedCount").value(3))
                .andExpect(jsonPath("$.validationErrors.length()").value(3));

        mockMvc.perform(get("/api/v1/tasks"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].title", hasItem("Valid task")))
                .andExpect(jsonPath("$[*].title", org.hamcrest.Matchers.not(hasItem("Bad status task"))));
    }

    @Test
    void tasksImportSkipsRowWithWrongColumnCount() throws Exception {
        String csv = """
                title,description,dueDate,status,important,area,effort
                Too few columns,desc,2026-05-01
                """;

        mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.TEXT_PLAIN).content(csv))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.importedCount").value(0))
                .andExpect(jsonPath("$.skippedCount").value(1))
                .andExpect(jsonPath("$.validationErrors[0]").value(containsString("invalid column count")));
    }

    @Test
    void csvImportSkipsBlankLinesAndHeaderRowButImportsEachRemainingLine() throws Exception {
        String csv = "title\n\nFirst imported\nSecond imported\n";

        String response = mockMvc.perform(post("/api/v1/import/csv").contentType(MediaType.TEXT_PLAIN).content(csv))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();

        org.assertj.core.api.Assertions.assertThat(response.trim()).isEqualTo("2");

        mockMvc.perform(get("/api/v1/tasks"))
                .andExpect(jsonPath("$[*].title", hasItem("First imported")))
                .andExpect(jsonPath("$[*].title", hasItem("Second imported")));
    }
    @Test
    void simpleCsvPreservesDescriptionsAndSkipsOnlyTheHeader() throws Exception {
        mockMvc.perform(post("/api/v1/import/csv").contentType("text/csv")
                        .content("title,description\nTitle page,\"Keep commas, please\"\nTitle\nOnly a title\n"))
                .andExpect(status().isOk()).andExpect(content().string("3"));
        List<Task> imported = tasks.findByUserId(owner);
        assertThat(imported).extracting(Task::getTitle).containsExactlyInAnyOrder("Title page", "Title", "Only a title");
        assertThat(imported).filteredOn(task -> task.getTitle().equals("Title page"))
                .extracting(Task::getDescription).containsExactly("Keep commas, please");
    }

    @Test
    void legacyImportsKeepTheirOrderOnEditAndParticipateInExplicitMoves() throws Exception {
        provisioning.provisionDefaultBoardForUser(owner);
        Long backlog = columns.findFirstByUserIdAndStatusOrderByPositionAsc(owner, Status.BACKLOG).orElseThrow().getId();
        List<Task> legacy = List.of(new Task("First"), new Task("Second"), new Task("Third"));
        legacy.forEach(card -> card.setUserId(owner));
        tasks.saveAll(legacy);
        mockMvc.perform(put("/api/v1/tasks/{id}", legacy.getFirst().getId()).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Edited first"}
                                """))
                .andExpect(status().isOk()).andExpect(jsonPath("$.position").value(0))
                .andExpect(jsonPath("$.boardColumnId").value(backlog));
        mockMvc.perform(post("/api/v1/board-lanes/{id}/move", legacy.getLast().getId())
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"boardColumnId":%d,"position":1}
                                """.formatted(backlog)))
                .andExpect(status().isOk());
        assertThat(tasks.findByUserIdAndStatusOrderByPositionAscIdAsc(owner, Status.BACKLOG))
                .extracting(Task::getTitle).containsExactly("Edited first", "Third", "Second");
    }

    @Test
    void importsAppendToEachWorkflowColumnAndEditingAMiddleCardPreservesOrder() throws Exception {
        provisioning.provisionDefaultBoardForUser(owner);
        Long backlog = columns.findFirstByUserIdAndStatusOrderByPositionAsc(owner, Status.BACKLOG).orElseThrow().getId();
        Long active = columns.findFirstByUserIdAndStatusOrderByPositionAsc(owner, Status.IN_PROGRESS).orElseThrow().getId();
        mockMvc.perform(post("/api/v1/tasks").contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Existing\"}")).andExpect(status().isCreated());
        mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.APPLICATION_JSON).content("""
                {"tasks":[{"title":"First"},{"title":"Active","status":"IN_PROGRESS"},{"title":"Second"}]}
                """)).andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/import/csv").contentType(MediaType.TEXT_PLAIN)
                .content("title\nThird\nFourth")).andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/import/tasks").contentType("text/csv").content("""
                title,description,dueDate,status,important,area,effort
                Next active,,,IN_PROGRESS,false,WORK,MEDIUM
                """)).andExpect(status().isOk());

        List<Task> queue = tasks.findByUserIdAndStatusOrderByPositionAscIdAsc(owner, Status.BACKLOG);
        List<Task> working = tasks.findByUserIdAndStatusOrderByPositionAscIdAsc(owner, Status.IN_PROGRESS);
        assertThat(queue).extracting(Task::getBoardColumnId).containsOnly(backlog);
        assertThat(working).extracting(Task::getBoardColumnId).containsOnly(active);
        assertThat(queue).extracting(Task::getTitle).containsExactly("Existing", "First", "Second", "Third", "Fourth");
        assertThat(working).extracting(Task::getTitle).containsExactly("Active", "Next active");
        for (List<Task> cards : List.of(queue, working)) {
            assertThat(cards).extracting(Task::getPosition).allMatch(p -> p > 0).isSorted().doesNotHaveDuplicates();
        }
        Task middle = queue.get(2);
        mockMvc.perform(put("/api/v1/tasks/{id}", middle.getId()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Edited\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.position").value(middle.getPosition()))
                .andExpect(jsonPath("$.boardColumnId").value(backlog));
        assertThat(tasks.findByUserIdAndStatusOrderByPositionAscIdAsc(owner, Status.BACKLOG))
                .extracting(Task::getTitle).containsExactly("Existing", "First", "Edited", "Third", "Fourth");
    }

    @Test
    void simpleCsvChecksAllOverlappingLimitsAndRollsBackTheBatch() throws Exception {
        limit("Broad", Status.BACKLOG, 20);
        limit("Tight", Status.BACKLOG, 2);
        mockMvc.perform(post("/api/v1/import/csv").contentType(MediaType.TEXT_PLAIN).content("title\nExisting"))
                .andExpect(status().isOk()).andExpect(content().string("1"));
        mockMvc.perform(post("/api/v1/import/csv").contentType(MediaType.TEXT_PLAIN).content("title\nFirst\nSecond"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(containsString("Tight")))
                .andExpect(jsonPath("$.message").value(containsString("No tasks were imported")));
        assertThat(tasks.findByUserId(owner)).extracting(Task::getTitle).containsExactly("Existing");
    }

    @Test
    void detailedCsvCountsOnlyValidRowsAndRejectsAllStatusesWhenOneWouldOverflow() throws Exception {
        limit("Release", Status.IN_PROGRESS, 1);
        String header = "title,description,dueDate,status,important,area,effort\n";
        String csv = header + "Fits,,,BACKLOG,false,WORK,MEDIUM\n"
                + "One,,,IN_PROGRESS,true,WORK,MEDIUM\nTwo,,,IN_PROGRESS,false,WORK,MEDIUM";
        mockMvc.perform(post("/api/v1/import/tasks").contentType("text/csv").content(csv))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(containsString("Release")));
        assertThat(tasks.findByUserId(owner)).isEmpty();
        mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.TEXT_PLAIN)
                        .content(header + "One,,,IN_PROGRESS,true,WORK,MEDIUM\nInvalid,,,IN_PROGRESS,true,UNKNOWN,MEDIUM"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.importedCount").value(1))
                .andExpect(jsonPath("$.skippedCount").value(1));
        assertThat(tasks.findByUserId(owner)).extracting(Task::getTitle).containsExactly("One");
    }

    @Test
    void jsonMapsOptionalFieldsAndChecksTheSameLimitsAsCsv() throws Exception {
        limit("Pipeline", Status.IN_PROGRESS, 1);
        mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.APPLICATION_JSON).content("""
                {"tasks":[{"title":"Simple"},{"title":"Review","description":"Check the API","dueDate":"2026-12-20",
                   "status":"IN_PROGRESS","important":true,"area":"WORK","effort":"QUICK"}]}
                """))
                .andExpect(status().isOk()).andExpect(jsonPath("$.importedCount").value(2))
                .andExpect(jsonPath("$.skippedCount").value(0)).andExpect(jsonPath("$.validationErrors").isEmpty());
        List<Task> imported = tasks.findByUserId(owner);
        assertThat(imported).filteredOn(task -> task.getTitle().equals("Simple"))
                .extracting(Task::getStatus).containsExactly(Status.BACKLOG);
        Task review = imported.stream().filter(task -> task.getTitle().equals("Review")).findFirst().orElseThrow();
        assertThat(review.getDescription()).isEqualTo("Check the API");
        assertThat(review.getDueDate()).isEqualTo("2026-12-20");
        assertThat(review.isImportant()).isTrue();
        assertThat(review.getArea().name()).isEqualTo("WORK");
        assertThat(review.getEffort().name()).isEqualTo("QUICK");
        mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.APPLICATION_JSON).content("""
                {"tasks":[{"title":"Would fit"},{"title":"Would exceed","status":"IN_PROGRESS"}]}
                """))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(containsString("Pipeline")));
        assertThat(tasks.findByUserId(owner)).hasSize(2);
    }

    @Test
    void mixedStatusBatchCannotOverfillOneGroupedColumn() throws Exception {
        var grouped = new SavedBoardView.DisplayColumn("Queue", Status.BACKLOG, 1, List.of(Status.NOT_STARTED));
        views.save(new SavedBoardView(owner, "Inbox", new SavedBoardView.Layout(List.of(), List.of(grouped))));
        mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.APPLICATION_JSON).content("""
                {"tasks":[{"title":"First"},{"title":"Second","status":"NOT_STARTED"}]}
                """))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(containsString("Queue")));
        assertThat(tasks.findByUserId(owner)).isEmpty();
        mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.APPLICATION_JSON).content("""
                {"tasks":[{"title":"First"},{"title":"In another column","status":"IN_PROGRESS"}]}
                """)).andExpect(status().isOk()).andExpect(jsonPath("$.importedCount").value(2));
        mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.TEXT_PLAIN).content("""
                title,description,dueDate,status,important,area,effort
                Second,,,NOT_STARTED,true,WORK,QUICK
                """))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(containsString("Queue")));
        assertThat(tasks.findByUserId(owner)).hasSize(2);
    }

    @Test
    void rejectsInvalidOrUnsupportedJsonWithoutPersistingEarlierTasks() throws Exception {
        for (String badRow : List.of("null", "{}", "{\"title\":\" \"}", "{\"title\":123}",
                "{\"title\":\"A\",\"userId\":1}", "{\"title\":\"A\",\"projectId\":1}",
                "{\"title\":\"A\",\"description\":true}", "{\"title\":\"A\",\"status\":1}",
                "{\"title\":\"A\",\"important\":\"true\"}", "{\"title\":\"A\",\"status\":\"UNKNOWN\"}",
                "{\"title\":\"A\",\"dueDate\":\"2026-02-31\"}")) {
            mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.APPLICATION_JSON)
                            .content("{\"tasks\":[{\"title\":\"Valid\"}," + badRow + "]}"))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").isNotEmpty());
        }
        for (String badBody : List.of("{", "{}", "{\"tasks\":[]}", "{\"tasks\":[{\"title\":\"Valid\"}],\"extra\":true}")) {
            mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.APPLICATION_JSON).content(badBody))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").isNotEmpty());
        }
        assertThat(tasks.findByUserId(owner)).isEmpty();
    }

    @Test
    void unassignedRowsIgnoreOtherOwnersAndProjectOnlyScopesAndRequireLogin() throws Exception {
        Long foreignOwner = owner;
        limit("Private", Status.BACKLOG, 1);
        loginTestUser();
        Project project = new Project("Scoped");
        project.setUserId(owner);
        project.setOwnerUserId(owner);
        limit("Project only", Status.BACKLOG, 1, projects.save(project).getId());
        String body = "{\"tasks\":[{\"title\":\"One\"},{\"title\":\"Two\"}]}";
        mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk()).andExpect(jsonPath("$.importedCount").value(2));
        assertThat(tasks.findByUserId(foreignOwner)).isEmpty();
        TestSecurityContextHolder.clearContext();
        mockMvc.perform(post("/api/v1/import/tasks").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/v1/import/csv").contentType(MediaType.TEXT_PLAIN).content("title\nPrivate"))
                .andExpect(status().isUnauthorized());
        assertThat(tasks.findByUserId(owner)).hasSize(2);
    }

    @Test
    void importAndOrdinaryCreationCannotBothTakeTheLastSlot() throws Exception {
        limit("Shared", Status.BACKLOG, 1);
        Authentication auth = TestSecurityContextHolder.getContext().getAuthentication();
        CyclicBarrier ready = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var csv = pool.submit(() -> attempt(ready, auth, "/api/v1/import/csv", MediaType.TEXT_PLAIN, "title\nImported"));
            var task = pool.submit(() -> attempt(ready, auth, "/api/v1/tasks", MediaType.APPLICATION_JSON, "{\"title\":\"Direct\"}"));
            int csvStatus = csv.get(20, TimeUnit.SECONDS);
            int taskStatus = task.get(20, TimeUnit.SECONDS);
            assertThat(List.of(csvStatus, taskStatus)).isIn(List.of(200, 400), List.of(400, 201));
        }
        assertThat(tasks.findByUserId(owner)).hasSize(1);
    }

    private int attempt(CyclicBarrier ready, Authentication auth, String path, MediaType type, String body) throws Exception {
        TestSecurityContextHolder.setAuthentication(auth);
        try {
            ready.await(10, TimeUnit.SECONDS);
            return mockMvc.perform(post(path).contentType(type).content(body)).andReturn().getResponse().getStatus();
        } finally {
            TestSecurityContextHolder.clearContext();
        }
    }

    private void limit(String name, Status status, int limit, Long... scopedProjects) {
        List<SavedBoardView.DisplayColumn> columns = Arrays.stream(Status.values())
                .map(value -> new SavedBoardView.DisplayColumn(value.name(), value, value == status ? limit : null))
                .toList();
        views.save(new SavedBoardView(owner, name, new SavedBoardView.Layout(List.of(scopedProjects), columns)));
    }
}

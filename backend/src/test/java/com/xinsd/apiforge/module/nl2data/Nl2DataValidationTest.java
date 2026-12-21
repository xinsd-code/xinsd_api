package com.xinsd.apiforge.module.nl2data;

import com.xinsd.apiforge.integration.ExternalDatabaseClient;
import com.xinsd.apiforge.integration.LlmClient;
import com.xinsd.apiforge.integration.PromptLoader;
import com.xinsd.apiforge.module.aimodel.AiModelService;
import com.xinsd.apiforge.module.databaseinstance.DatabaseInstanceService;
import com.xinsd.apiforge.security.SessionContext;
import com.xinsd.apiforge.security.SessionHolder;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

class Nl2DataValidationTest {
  private final DatabaseInstanceService databases = mock(DatabaseInstanceService.class);
  private final AiModelService models = mock(AiModelService.class);
  private final ExternalDatabaseClient client = mock(ExternalDatabaseClient.class);
  private final LlmClient llm = mock(LlmClient.class);
  private final Nl2DataHistoryMapper history = mock(Nl2DataHistoryMapper.class);
  private final Nl2DataService service = new Nl2DataService(
      databases, models, client, llm, mock(PromptLoader.class), history);

  @BeforeEach
  void login() {
    SessionHolder.set(new SessionContext("test-session", "test-user", "test-workspace"));
  }

  @AfterEach
  void clearSession() {
    SessionHolder.clear();
  }

  @Test
  void missingModelIsRejectedBeforeCallingDependencies() {
    assertInvalidModel(Map.of());
  }

  @Test
  void nullModelIsRejectedBeforeCallingDependencies() {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("selectedModel", null);
    assertInvalidModel(body);
  }

  @Test
  void wrongModelTypesAreRejectedBeforeCallingDependencies() {
    for (Object selected : List.of("model", List.of(), 1, true)) {
      assertInvalidModel(Map.of("selectedModel", selected));
    }
  }

  @Test
  void incompleteModelIsRejectedBeforeCallingDependencies() {
    for (Map<String, Object> selected : List.<Map<String, Object>>of(
        Map.of(), Map.of("profileId", "profile"), Map.of("modelId", "model"),
        Map.of("profileId", " ", "modelId", "model"))) {
      assertInvalidModel(Map.of("selectedModel", selected));
    }
  }

  @Test
  void missingDatabaseIsStillValidatedAfterModel() {
    IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
        () -> service.chat(Map.of("selectedModel", Map.of("profileId", "profile", "modelId", "model"))));
    assertEquals("请先选择数据源。", error.getMessage());
    verifyNoInteractions(databases, models, client, llm);
  }

  @Test
  void historyUsesSessionWorkspaceEvenWhenClientSuppliesAnother() {
    service.history();
    verify(history).findRecent("test-workspace", 24);
    service.createHistory(Map.of("id", "same-id", "timestamp", "2026-12-01", "sql", "SELECT 1", "workspaceId", "other"));
    verify(history).findRecent("test-workspace", 500);
    verify(history).insert(eq("test-workspace"), any(Nl2DataHistoryRecord.class));
    assertThrows(com.xinsd.apiforge.common.ApiException.class, () ->
        service.setHistoryReference("same-id", Map.of("isReference", true, "workspaceId", "other")));
    verify(history).updateReference(eq("test-workspace"), eq("same-id"), eq(true), anyString());
    assertThrows(com.xinsd.apiforge.common.ApiException.class, () -> service.deleteHistory("same-id"));
    verify(history).delete("test-workspace", "same-id");
  }

  private void assertInvalidModel(Map<String, Object> body) {
    IllegalArgumentException error = assertThrows(IllegalArgumentException.class, () -> service.chat(body));
    assertEquals("请先在模型管理中配置并选择可用模型。", error.getMessage());
    verifyNoInteractions(databases, models, client, llm);
  }
}

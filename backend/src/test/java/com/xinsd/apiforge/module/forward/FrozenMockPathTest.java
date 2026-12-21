package com.xinsd.apiforge.module.forward;

import com.xinsd.apiforge.integration.VariableResolver;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

class FrozenMockPathTest {
  @Test
  void matchesBraceAndColonPathsFromTheRequest() {
    Map<String, Object> context = Map.of("$requestPath", "/users/123");
    assertEquals(Map.of("id", "123"), ForwardService.frozenMockPathParams("/users/{id}", Map.of(), context));
    assertEquals(Map.of("id", "123"), ForwardService.frozenMockPathParams("/users/:id", Map.of(), context));
    assertEquals("123", VariableResolver.substitutePathParams("{{id}}", ForwardService.frozenMockPathParams("/users/:id", Map.of(), context)));
  }

  @Test
  void fetchUsesBoundParamsWhenTheOuterRequestPathIsAbsent() {
    Map<String, Object> runParams = new LinkedHashMap<>();
    runParams.put("id", 123);
    Map<String, String> params = ForwardService.frozenMockPathParams("/users/{id}", runParams, Map.of());
    assertEquals("123", params.get("id"));
    assertEquals("123", VariableResolver.substitutePathParams("{{id}}", params));
    assertFalse(params.containsKey("$requestPath"));
  }

  @Test
  void publishSnapshotIsRemovedBeforeASourceSave() {
    Map<String, Object> nodeConfig = new LinkedHashMap<>();
    nodeConfig.put("sourceType", "mock");
    nodeConfig.put("targetId", "m1");
    nodeConfig.put("targetSnapshot", Map.of("responseBody", "old"));
    Object sanitized = ForwardService.stripPublishSnapshots(Map.of("nodes", List.of(Map.of("type", "fetch", "config", nodeConfig))));
    @SuppressWarnings("unchecked")
    Map<String, Object> config = (Map<String, Object>) ((List<Map<String, Object>>) ((Map<?, ?>) sanitized).get("nodes")).get(0).get("config");
    assertEquals("m1", config.get("targetId"));
    assertFalse(config.containsKey("targetSnapshot"));
  }
}

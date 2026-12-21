package com.xinsd.apiforge.module.official;

import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

class PublishSnapshotRestoreTest {
  @Test
  void sourceConfigDropsNestedFetchSnapshots() {
    Map<String, Object> nodeConfig = new LinkedHashMap<>();
    nodeConfig.put("sourceType", "mock");
    nodeConfig.put("targetId", "m1");
    nodeConfig.put("targetSnapshot", Map.of("responseBody", "old"));
    Map<String, Object> snapshot = new LinkedHashMap<>();
    snapshot.put("name", "编排");
    snapshot.put("targetSnapshot", Map.of("url", "http://old"));
    snapshot.put("groupVarsSnapshot", List.of());
    snapshot.put("orchestration", Map.of("nodes", List.of(Map.of("type", "fetch", "config", nodeConfig))));

    Map<String, Object> source = OfficialApiService.sourceConfigFromSnapshot(snapshot, "src-1");
    assertEquals("src-1", source.get("id"));
    assertFalse(source.containsKey("targetSnapshot"));
    assertFalse(source.containsKey("groupVarsSnapshot"));

    @SuppressWarnings("unchecked")
    Map<String, Object> restoredNode = ((List<Map<String, Object>>) ((Map<?, ?>) source.get("orchestration")).get("nodes")).get(0);
    @SuppressWarnings("unchecked")
    Map<String, Object> config = (Map<String, Object>) restoredNode.get("config");
    assertEquals("m1", config.get("targetId"));
    assertFalse(config.containsKey("targetSnapshot"));
  }
}

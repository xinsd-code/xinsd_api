package com.xinsd.apiforge.module.mock;

import com.xinsd.apiforge.common.Jsons;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** 场景匹配规则钉住（N1）：priority 升序首个命中、headers/params/bodyContains 全满足、无命中回落 null */
class MockRuntimeScenarioTest {

  private static MockRecord mockWithScenarios(String scenariosJson) {
    MockRecord mock = new MockRecord();
    mock.setScenarios(scenariosJson);
    return mock;
  }

  @Test
  void highestPriorityScenarioWinsWhenItMatches() {
    MockRecord mock = mockWithScenarios(Jsons.write(List.of(
        Map.of("name", "低优先级", "priority", 5, "match", Map.of("params", Map.of("status", "any")), "status", 200, "body", "{\"a\":1}"),
        Map.of("name", "高优先级", "priority", 1, "match", Map.of("params", Map.of("status", "deleted")), "status", 410, "body", "{\"gone\":true}")
    )));
    Map<String, Object> scenario = MockRuntime.matchScenario(mock, Map.of(), Map.of("status", "deleted"), null);
    assertEquals("高优先级", String.valueOf(scenario.get("name")));
  }

  @Test
  void fallsBackToLowerPriorityWhenTopDoesNotMatch() {
    MockRecord mock = mockWithScenarios(Jsons.write(List.of(
        Map.of("name", "专属", "priority", 1, "match", Map.of("params", Map.of("status", "deleted")), "status", 410, "body", "{}"),
        Map.of("name", "兜底", "priority", 9, "match", Map.of("params", Map.of("status", "active")), "status", 200, "body", "{}")
    )));
    Map<String, Object> scenario = MockRuntime.matchScenario(mock, Map.of(), Map.of("status", "active"), null);
    assertEquals("兜底", String.valueOf(scenario.get("name")));
  }

  @Test
  void matchesHeaderCaseInsensitivelyAndBodyContains() {
    MockRecord mock = mockWithScenarios(Jsons.write(List.of(
        Map.of("name", "头部", "priority", 0,
            "match", Map.of("headers", Map.of("X-Trace-Flag", "debug"), "bodyContains", "\"status\":\"deleted\""),
            "status", 409, "body", "{}")
    )));
    Map<String, Object> hit = MockRuntime.matchScenario(mock, Map.of("x-trace-flag", "debug"), Map.of(),
        "{\"status\":\"deleted\"}");
    assertEquals("头部", String.valueOf(hit.get("name")));
    assertNull(MockRuntime.matchScenario(mock, Map.of("x-trace-flag", "debug"), Map.of(), "{\"status\":\"active\"}"));
    assertNull(MockRuntime.matchScenario(mock, Map.of(), Map.of(), "{\"status\":\"deleted\"}"));
  }

  @Test
  void allConditionsMustMatchAndNoHitReturnsNull() {
    MockRecord mock = mockWithScenarios(Jsons.write(List.of(
        Map.of("name", "组合", "priority", 0,
            "match", Map.of("params", Map.of("id", "9"), "headers", Map.of("x-mode", "dry")),
            "status", 200, "body", "{}")
    )));
    assertEquals("组合", String.valueOf(MockRuntime.matchScenario(
        mock, Map.of("x-mode", "dry"), Map.of("id", "9"), null).get("name")));
    assertNull(MockRuntime.matchScenario(mock, Map.of("x-mode", "live"), Map.of("id", "9"), null));
    assertNull(MockRuntime.matchScenario(new MockRecord(), Map.of(), Map.of(), null));
  }
}

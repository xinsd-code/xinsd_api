package com.xinsd.apiforge.integration;

import static org.junit.jupiter.api.Assertions.*;

import com.xinsd.apiforge.common.ApiException;
import java.util.*;
import org.junit.jupiter.api.Test;

class AgentOrchestrationTest {
  @Test
  void joinsByKeyAndProjectsUnmatchedOrders() {
    var orders = List.of(Map.of("id", 1, "customer", 7), Map.of("id", 2, "customer", 9));
    var nodes =
        List.of(
            Map.of(
                "id",
                "lookup",
                "type",
                "fetch",
                "config",
                Map.of("outputKey", "tiers", "mergeToData", false)),
            Map.of(
                "id",
                "join",
                "type",
                "join",
                "config",
                Map.of(
                    "left",
                    "data",
                    "right",
                    "$source.tiers",
                    "leftKey",
                    "customer",
                    "rightKey",
                    "id",
                    "as",
                    "match")),
            Map.of(
                "id",
                "out",
                "type",
                "output",
                "config",
                Map.of("mode", "replace", "fields", Map.of("id", "id", "tier", "match.tier"))));
    var result =
        (List<?>)
            OrchestrationEngine.applyOrchestration(
                Map.of("data", orders),
                Map.of("nodes", nodes),
                new HashMap<>(),
                (config, row, ctx) -> List.of(Map.of("id", 7, "tier", "gold")));
    assertEquals(Map.of("id", 1, "tier", "gold"), result.get(0));
    var unmatched = (Map<?, ?>) result.get(1);
    assertEquals(2, unmatched.get("id"));
    assertTrue(unmatched.containsKey("tier"));
    assertNull(unmatched.get("tier"));
  }

  @Test
  void rejectsDisconnectedNodesBeforeSaving() {
    var graph =
        Map.<String, Object>of(
            "nodes", List.of(Map.of("id", "orphan", "type", "map")), "edges", List.of());
    assertThrows(ApiException.class, () -> OrchestrationEngine.validateGraph(graph));
  }
}

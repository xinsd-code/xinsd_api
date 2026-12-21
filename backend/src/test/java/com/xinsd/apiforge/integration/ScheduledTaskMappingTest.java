package com.xinsd.apiforge.integration;

import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ScheduledTaskMappingTest {
  @Test
  void expandsDbApiRowsAndJsonArrays() {
    Map<String, Object> dbApi = Map.of("rows", List.of(Map.of("id", 1), Map.of("id", 2)), "summary", "ok");
    assertEquals(2, ScheduledTaskMapping.records(dbApi, true).size());
    assertEquals(1, ScheduledTaskMapping.records(dbApi, false).size());
    assertEquals(2, ScheduledTaskMapping.records(List.of("a", "b"), false).size());
    assertEquals(1, ScheduledTaskMapping.records(Map.of("id", 3), false).size());
    Map<String, Object> wrapped = Map.of("datas", List.of(Map.of("id", "a"), Map.of("id", "b")));
    assertEquals(1, ScheduledTaskMapping.records(wrapped, false, null).size());
    assertEquals(2, ScheduledTaskMapping.records(wrapped, false, "datas").size());
    assertEquals(1, ScheduledTaskMapping.records(wrapped, false, "$").size());
    assertEquals("datas", ScheduledTaskMapping.listPaths(wrapped).get(0).get("path"));
  }

  @Test
  void writesDistinctCacheKeysForListRows() {
    Map<String, Object> first = Map.of("id", "selftest-1");
    Map<String, Object> second = Map.of("id", "selftest-2");
    assertEquals("cache:selftest-1", ScheduledTaskMapping.cacheKey("cache", Map.of(), first, first, 2, 0, List.of("id")));
    assertEquals("cache:selftest-2", ScheduledTaskMapping.cacheKey("cache", Map.of(), second, second, 2, 1, List.of("id")));
    assertEquals("cache:2", ScheduledTaskMapping.cacheKey("cache", Map.of(), second, Map.of(), 2, 1, List.of()));
    assertEquals("cache", ScheduledTaskMapping.cacheKey("cache", Map.of(), first, first, 1, 0, List.of("id")));
    assertEquals("cache:selftest-1", ScheduledTaskMapping.cacheKey("cache:{{response.id}}", Map.of(), first, first, 2, 0, List.of("id")));
  }

  @Test
  void resolvesParamsAndResponsePaths() {
    Map<String, Object> params = new LinkedHashMap<>();
    params.put("city", "hz");
    Map<String, Object> row = Map.of("id", 7, "name", "west");
    assertEquals("hz", ScheduledTaskMapping.resolve("params.city", params, row));
    assertEquals(7, ScheduledTaskMapping.resolve("response.id", params, row));
    assertEquals(params, ScheduledTaskMapping.resolve("params", params, row));
    assertNull(ScheduledTaskMapping.resolve("response.missing", params, row));
    assertFalse(ScheduledTaskMapping.validSource("body.id"));
    assertThrows(IllegalArgumentException.class, () -> ScheduledTaskMapping.resolve("body.id", params, row));
  }

  @Test
  void mapsRowAndBuildsRedisKey() {
    List<Map<String, Object>> mappings = List.of(
        Map.of("column", "id", "source", "response.id"),
        Map.of("column", "city", "source", "params.city")
    );
    Map<String, Object> mapped = ScheduledTaskMapping.mapRow(mappings, Map.of("city", "hz"), Map.of("id", 7));
    assertEquals(7, mapped.get("id"));
    assertEquals("hz", mapped.get("city"));
    assertEquals("order:hz:7", ScheduledTaskMapping.redisKey("order:{{params.city}}:{{response.id}}", Map.of("city", "hz"), Map.of("id", 7)));
    assertTrue(ScheduledTaskMapping.keyUsesResponse("order:{{ response.id }}"));
    assertFalse(ScheduledTaskMapping.keyUsesResponse("order:{{params.city}}"));
    assertThrows(IllegalArgumentException.class, () -> ScheduledTaskMapping.redisKey("{{response.missing}}", Map.of(), Map.of()));
  }

  @Test
  void samplesLeafPathsFromTheFirstRecord() {
    Map<String, Object> row = new LinkedHashMap<>();
    row.put("id", 1);
    row.put("profile", Map.of("name", "ada"));
    row.put("tags", List.of("a", "b"));
    List<Map<String, Object>> fields = ScheduledTaskMapping.sampleFields(row, 20);
    assertEquals("id", fields.get(0).get("path"));
    assertEquals("1", fields.get(0).get("sample"));
    assertEquals("profile.name", fields.get(1).get("path"));
    assertEquals("ada", fields.get(1).get("sample"));
    assertEquals("tags.0", fields.get(2).get("path"));
    assertEquals("a", fields.get(2).get("sample"));
  }
}

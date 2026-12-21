package com.xinsd.apiforge.integration;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class RedisQueryResultTest {
  @Test
  void missingKeyIsAnEmptyRowInsteadOfFailing() {
    Map<String, Object> payload = ExternalDatabaseClient.redisPayload("get", null);
    assertEquals("命令 GET 执行成功，结果为空", payload.get("summary"));
    List<?> rows = (List<?>) payload.get("rows");
    assertNull(((Map<?, ?>) rows.get(0)).get("value"));
  }

  @Test
  void presentValueIsReturnedAsText() {
    Map<String, Object> payload = ExternalDatabaseClient.redisPayload("get", "alice");
    List<?> rows = (List<?>) payload.get("rows");
    assertEquals("alice", ((Map<?, ?>) rows.get(0)).get("value"));
  }

  @Test
  void listMayContainMissingEntries() {
    Map<String, Object> payload = ExternalDatabaseClient.redisPayload("mget", java.util.Arrays.asList("a", null));
    List<?> rows = (List<?>) payload.get("rows");
    assertEquals("a", ((Map<?, ?>) rows.get(0)).get("value"));
    assertNull(((Map<?, ?>) rows.get(1)).get("value"));
  }
}

package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.Jsons;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class RedisCommandTemplateTest {
  @Test
  void redisCommandInlinesVariableIntoTemplate() {
    Map<String, Object> compiled = SqlCompiler.compile(
        "redis",
        "GET user:{{id}}",
        List.of(Map.of("variableKey", "id", "staticValue", "42")),
        List.of(),
        Map.of()
    );
    assertEquals("GET user:42", compiled.get("sql"));
    assertEquals(compiled.get("sql"), compiled.get("previewSql"));
    assertEquals(List.of(), compiled.get("values"));
  }

  @Test
  void redisCommandResolvesInputValue() {
    Map<String, Object> compiled = SqlCompiler.compile(
        "redis",
        "HGETALL session:{{token}}",
        List.of(),
        List.of(Map.of("key", "token", "type", "string", "defaultValue", "guest")),
        Map.of("token", "abc123")
    );
    assertEquals("HGETALL session:abc123", compiled.get("sql"));
  }

  @Test
  void redisCommandExpandsListValue() {
    Map<String, Object> compiled = SqlCompiler.compile(
        "redis",
        "MGET {{keys}}",
        List.of(),
        List.of(Map.of("key", "keys", "type", "array")),
        Map.of("keys", List.of("a", "b"))
    );
    assertEquals("MGET a b", compiled.get("sql"));
  }

  @Test
  void redisCommandRejectsMissingValue() {
    IllegalArgumentException error = assertThrows(IllegalArgumentException.class, () ->
        SqlCompiler.compile("redis", "GET user:{{id}}", List.of(), List.of(), Map.of())
    );
    assertEquals("Redis 命令变量 {{id}} 缺少取值", error.getMessage());
  }

  @Test
  void redisCommandRejectsQuotedValue() {
    assertThrows(IllegalArgumentException.class, () ->
        SqlCompiler.compile("redis", "GET {{key}}", List.of(), List.of(), Map.of("key", "a\"b"))
    );
    assertThrows(IllegalArgumentException.class, () ->
        SqlCompiler.compile("redis", "GET {{key}}", List.of(), List.of(), Map.of("key", "'abc'"))
    );
  }

  @Test
  void redisCommandRejectsWhitespaceValue() {
    IllegalArgumentException error = assertThrows(IllegalArgumentException.class, () ->
        SqlCompiler.compile("redis", "GET {{key}}", List.of(), List.of(), Map.of("key", "a b"))
    );
    assertEquals("Redis 命令变量 {{key}} 的取值不能包含空白字符", error.getMessage());
  }

  @Test
  void mysqlKeepsPlaceholderBindings() {
    Map<String, Object> compiled = SqlCompiler.compile(
        "mysql",
        "SELECT * FROM users WHERE id = {{id}}",
        List.of(Map.of("variableKey", "id", "staticValue", "42")),
        List.of(),
        Map.of()
    );
    assertEquals("SELECT * FROM users WHERE id = ?", compiled.get("sql"));
    assertEquals(List.of("42"), compiled.get("values"));
  }

  @Test
  void redisPreviewTruncatesRowsInMemoryWithoutSqlWrap() {
    AtomicReference<String> executedSql = new AtomicReference<>();
    ExternalDatabaseClient client = new ExternalDatabaseClient(500, 15, 300) {
      @Override
      public Map<String, Object> query(Map<String, Object> instance, String sql, List<Object> values) {
        executedSql.set(sql);
        List<Map<String, Object>> rows = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
          rows.add(new LinkedHashMap<>(Map.of("key", "k" + i)));
        }
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("engine", "redis");
        payload.put("columns", List.of("key"));
        payload.put("rows", rows);
        payload.put("summary", "5 rows");
        return payload;
      }
    };
    Map<String, Object> execution = SqlCompiler.executeWithPreview(
        client,
        Map.of("type", "redis", "name", "redis-test"),
        "KEYS *",
        List.of(),
        List.of(),
        Map.of(),
        2
    );
    assertEquals("KEYS *", executedSql.get());
    Map<String, Object> result = Jsons.map(execution.get("result"));
    assertEquals(2, ((List<?>) result.get("rows")).size());
    assertEquals("预览已截断，展示前 2 行", result.get("summary"));
  }
}

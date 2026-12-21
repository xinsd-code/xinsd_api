package com.xinsd.apiforge.integration;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JsonBodiesTest {
  @Test
  void roundTripKeepsSpecialCharacterAndCjkKeys() throws Exception {
    Map<String, Object> body = Map.of(
        "a.b", 1,
        "c[0]", 2,
        "d", Map.of("e.f", List.of(3)),
        "总数", "值"
    );
    String original = com.xinsd.apiforge.common.Jsons.write(body);
    Object rebuilt = JsonBodies.build(JsonBodies.flatten(com.xinsd.apiforge.common.Jsons.MAPPER.readValue(original, Object.class)));
    assertEquals(original, com.xinsd.apiforge.common.Jsons.write(rebuilt));
  }

  @Test
  void buildsNestedStructureFromPlainPaths() {
    List<JsonBodies.Field> fields = List.of(
        new JsonBodies.Field("user.id", "integer", "5"),
        new JsonBodies.Field("items[0].sku", "string", "x"),
        new JsonBodies.Field("flag", "boolean", "true")
    );
    assertEquals("{\"user\":{\"id\":5},\"items\":[{\"sku\":\"x\"}],\"flag\":true}", com.xinsd.apiforge.common.Jsons.write(JsonBodies.build(fields)));
  }

  @Test
  void buildsArrayRootFromIndexedPaths() {
    List<JsonBodies.Field> fields = List.of(
        new JsonBodies.Field("[0]", "integer", "1"),
        new JsonBodies.Field("[1]", "integer", "2")
    );
    assertEquals("[1,2]", com.xinsd.apiforge.common.Jsons.write(JsonBodies.build(fields)));
  }

  @Test
  void flattenToMapKeepsRawTopLevelKeys() throws Exception {
    Map<String, Object> input = com.xinsd.apiforge.common.Jsons.MAPPER.readValue("{\"a.b\": 1, \"user\": {\"id\": 2}}", Map.class);
    Map<String, Object> flat = JsonBodies.flattenToMap(input);
    // 顶层原始键原样保留（模板 {{a.b}} 不受转义影响）；展平路径对特殊键是转义形式
    assertEquals(1, flat.get("a.b"));
    assertTrue(flat.containsKey("a\\.b"));
    assertEquals("2", flat.get("$.user.id"));
  }
}

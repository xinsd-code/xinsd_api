package com.xinsd.apiforge;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.integration.JsonBodyMatcher;
import com.xinsd.apiforge.integration.MongoQueryCompat;
import com.xinsd.apiforge.integration.OrchestrationEngine;
import com.xinsd.apiforge.integration.PathMatcher;
import com.xinsd.apiforge.integration.RedisKeys;
import com.xinsd.apiforge.integration.SqlCompiler;
import com.xinsd.apiforge.integration.SqlSupport;
import com.xinsd.apiforge.security.CryptoService;
import com.xinsd.apiforge.security.SsrfGuard;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GoldenEngineTest {
  @Test
  void pathMatchingSupportsRestfulParams() {
    PathMatcher.MatchResult hit = PathMatcher.match("/users/:id", "/users/42");
    assertTrue(hit.matched());
    assertEquals("42", hit.params().get("id"));
    assertFalse(PathMatcher.match("/users/:id", "/orders/42").matched());
  }

  @Test
  void jsonBodyMatcherIgnoresEmptyExpected() {
    assertTrue(JsonBodyMatcher.matchConfiguredJsonBody("", Map.of("a", 1)));
    assertTrue(JsonBodyMatcher.matchConfiguredJsonBody("{\"type\":\"query\"}", Map.of("type", "query", "extra", true)));
    assertFalse(JsonBodyMatcher.matchConfiguredJsonBody("{\"type\":\"query\"}", Map.of("type", "other")));
  }

  @Test
  void orchestrationPipelineMatchesGoldenSample() {
    Map<String, Object> sample = Map.of(
        "code", 0,
        "data", List.of(
            Map.of("id", 1, "name", "alpha", "price", 100, "extra", true),
            Map.of("id", 2, "name", "beta", "price", 80, "extra", false),
            Map.of("id", 3, "name", "gamma", "price", 200, "extra", true)
        )
    );
    Map<String, Object> orchestration = Map.of("nodes", List.of(
        Map.of("id", "filter_1", "type", "filter", "order", 0, "config", Map.of("mode", "include", "fields", List.of("code", "data[].id", "data[].name", "data[].price"))),
        Map.of("id", "map_1", "type", "map", "order", 1, "config", Map.of("mappings", List.of(Map.of("from", "data[].price", "to", "amount")))),
        Map.of("id", "compute_1", "type", "compute", "order", 2, "config", Map.of("computations", List.of(Map.of("field", "data[].discountPrice", "expression", "{{amount}} * 0.9")))),
        Map.of("id", "sort_1", "type", "sort", "order", 3, "config", Map.of("arrayPath", "data", "sortField", "discountPrice", "order", "desc", "limit", 2))
    ));
    Object result = OrchestrationEngine.applyOrchestration(Jsons.deepClone(sample), orchestration, Map.of());
    String json = Jsons.write(result);
    assertTrue(json.contains("discountPrice"));
    assertTrue(json.contains("180"));
  }

  @Test
  void computeExpressionWorksWhenSourceFieldIsBlankString() {
    // 编辑器新建 compute 规则默认 sourceField: ""，必须走 expression 分支而不是解析空字段
    Map<String, Object> orchestration = Map.of(
        "nodes", List.of(
            Map.of("id", "c1", "type", "compute", "order", 0, "config", Map.of(
                "computations", List.of(Map.of("field", "total", "expression", "{{price}} * 2", "sourceField", "")))
            )
        ),
        "edges", List.of(Map.of("id", "e1", "source", "__input__", "target", "c1"), Map.of("id", "e2", "source", "c1", "target", "__output__"))
    );
    Map<String, Object> result = Jsons.map(OrchestrationEngine.applyOrchestration(Map.of("price", 21), orchestration, new LinkedHashMap<>()));
    assertEquals(42.0, result.get("total"));
  }

  @Test
  void computeArithMatchesFrontendGoldenSemantics() {
    // 与 frontend/tests/golden-engine.test.ts 的 evalArithmetic 用例同一输入同一断言（钉住两侧对齐）
    assertEquals(Double.POSITIVE_INFINITY, computeOut("{{a}} / 0", Map.of("a", 1)));
    assertTrue(Double.isNaN((Double) computeOut("{{a}} / {{b}}", Map.of("a", 0, "b", 0))));
    assertEquals(-3.0, computeOut("-{{a}}", Map.of("a", 3)));
    assertEquals(3.0, computeOut("({{a}}+2", Map.of("a", 1)));
    assertEquals(12.0, computeOut("{{a}} {{b}}", Map.of("a", 1, "b", 2)));
    assertEquals(-8.0, computeOut("-{{a}}-3", Map.of("a", 5)));
    assertEquals("1.23456789E7 * 0.1", computeOut("{{total}} * 0.1", Map.of("total", 12345678.9)));
    assertEquals("5undefined-3", computeOut("{{a}}{{missing}}-3", Map.of("a", 5)));
  }

  @Test
  void jsonPathRefsResolveAgainstCurrentData() {
    // 与 frontend/tests/golden-engine.test.ts 的 jsonPathRefsResolveAgainstCurrentData 同输入同断言：
    // $.price / $ 是当前数据的 JSONPath 写法（取数绑定、模板里使用）
    assertEquals(42.0, computeOut("{{$.price}} * 2", Map.of("price", 21)));
  }

  private Object computeOut(String expression, Map<String, Object> data) {
    Map<String, Object> orchestration = Map.of(
        "nodes", List.of(Map.of("id", "c", "type", "compute", "order", 0, "config", Map.of("computations", List.of(Map.of("field", "out", "expression", expression))))),
        "edges", List.of(Map.of("id", "e1", "source", "__input__", "target", "c"), Map.of("id", "e2", "source", "c", "target", "__output__"))
    );
    return Jsons.map(OrchestrationEngine.applyOrchestration(Jsons.deepClone(data), orchestration, new LinkedHashMap<>())).get("out");
  }

  @Test
  void filterIncludeAndSortEdgeSemanticsMatchFrontendGolden() {
    // 空路径 fields → include 返回全量（与前端对齐用例同断言）
    Map<String, Object> includeAll = Map.of(
        "nodes", List.of(Map.of("id", "f", "type", "filter", "order", 0, "config", Map.of("mode", "include", "fields", List.of("")))),
        "edges", List.of(Map.of("id", "e1", "source", "__input__", "target", "f"), Map.of("id", "e2", "source", "f", "target", "__output__"))
    );
    assertEquals(Map.of("a", 1, "b", 2), OrchestrationEngine.applyOrchestration(Map.of("a", 1, "b", 2), includeAll, Map.of()));

    // sort 码点比较（大写在小写前）
    Map<String, Object> sort = Map.of(
        "nodes", List.of(Map.of("id", "s", "type", "sort", "order", 0, "config", Map.of("arrayPath", "rows", "sortField", "label", "order", "asc"))),
        "edges", List.of(Map.of("id", "e1", "source", "__input__", "target", "s"), Map.of("id", "e2", "source", "s", "target", "__output__"))
    );
    Map<String, Object> sorted = Jsons.map(OrchestrationEngine.applyOrchestration(
        Map.of("rows", List.of(Map.of("label", "a"), Map.of("label", "B"), Map.of("label", "C"))), sort, Map.of()));
    assertEquals(List.of("B", "C", "a"), ((List<?>) sorted.get("rows")).stream().map(item -> ((Map<?, ?>) item).get("label")).toList());
  }

  @Test
  void edgesDriveExecutionOrderAndSkipUnconnectedNodes() {
    Map<String, Object> orchestration = Map.of(
        "nodes", List.of(
            Map.of("id", "a", "type", "compute", "order", 0, "config", Map.of("computations", List.of(Map.of("field", "a", "expression", "{{price}} + 1")))),
            Map.of("id", "b", "type", "compute", "order", 1, "config", Map.of("computations", List.of(Map.of("field", "b", "expression", "{{price}} + 2")))),
            Map.of("id", "orphan", "type", "compute", "order", 2, "config", Map.of("computations", List.of(Map.of("field", "orphan", "expression", "1"))))
        ),
        "edges", List.of(
            Map.of("id", "e1", "source", "__input__", "target", "b"),
            Map.of("id", "e2", "source", "b", "target", "a"),
            Map.of("id", "e3", "source", "a", "target", "__output__")
        )
    );
    Map<String, Object> result = Jsons.map(OrchestrationEngine.applyOrchestration(Map.of("price", 10), orchestration, new LinkedHashMap<>()));
    assertEquals(11.0, result.get("a"));
    assertEquals(12.0, result.get("b"));
    assertFalse(result.containsKey("orphan"));

    Map<String, Object> cyclic = Map.of(
        "nodes", List.of(
            Map.of("id", "a", "type", "compute", "order", 0, "config", Map.of("computations", List.of())),
            Map.of("id", "b", "type", "compute", "order", 1, "config", Map.of("computations", List.of()))
        ),
        "edges", List.of(
            Map.of("id", "e1", "source", "__input__", "target", "a"),
            Map.of("id", "e2", "source", "a", "target", "b"),
            Map.of("id", "e3", "source", "b", "target", "a")
        )
    );
    assertThrows(ApiException.class, () -> OrchestrationEngine.applyOrchestration(Map.of(), cyclic, new LinkedHashMap<>()));
  }

  @Test
  void parallelBranchesMergeIntoTheOutput() {
    Map<String, Object> orchestration = Map.of(
        "nodes", List.of(
            Map.of("id", "a", "type", "compute", "order", 0, "config", Map.of("computations", List.of(Map.of("field", "a", "expression", "{{price}} + 1")))),
            Map.of("id", "b", "type", "compute", "order", 1, "config", Map.of("computations", List.of(Map.of("field", "b", "expression", "{{price}} + 2"))))
        ),
        "edges", List.of(
            Map.of("id", "e1", "source", "__input__", "target", "a"),
            Map.of("id", "e2", "source", "__input__", "target", "b"),
            Map.of("id", "e3", "source", "a", "target", "__output__"),
            Map.of("id", "e4", "source", "b", "target", "__output__")
        )
    );
    Map<String, Object> result = Jsons.map(OrchestrationEngine.applyOrchestration(Map.of("price", 10), orchestration, new LinkedHashMap<>()));
    assertEquals(10, result.get("price"));
    assertEquals(11.0, result.get("a"));
    assertEquals(12.0, result.get("b"));
  }

  @Test
  void parallelFetchNodesRunConcurrently() throws Exception {
    CountDownLatch started = new CountDownLatch(2);
    AtomicBoolean overlapped = new AtomicBoolean(false);
    Map<String, Object> orchestration = Map.of(
        "nodes", List.of(
            Map.of("id", "fa", "type", "fetch", "order", 0, "config", Map.of("outputKey", "users", "sourceType", "http")),
            Map.of("id", "fb", "type", "fetch", "order", 1, "config", Map.of("outputKey", "orders", "sourceType", "http"))
        ),
        "edges", List.of(
            Map.of("id", "e1", "source", "__input__", "target", "fa"),
            Map.of("id", "e2", "source", "__input__", "target", "fb"),
            Map.of("id", "e3", "source", "fa", "target", "__output__"),
            Map.of("id", "e4", "source", "fb", "target", "__output__")
        )
    );
    Map<String, Object> context = new LinkedHashMap<>();
    OrchestrationEngine.applyOrchestration(Map.of("ok", true), orchestration, context, (config, current, ctx) -> {
      started.countDown();
      try {
        overlapped.set(started.await(2, TimeUnit.SECONDS));
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        throw new IllegalStateException(e);
      }
      return Map.of("key", config.get("outputKey"));
    });
    assertTrue(overlapped.get());
    Map<String, Object> sources = Jsons.map(context.get("$sources"));
    assertEquals("users", Jsons.map(sources.get("users")).get("key"));
    assertEquals("orders", Jsons.map(sources.get("orders")).get("key"));
  }

  @Test
  void computeResolvesSourceVariable() {
    Map<String, Object> context = new LinkedHashMap<>();
    context.put("$sources", Map.of("stats", Map.of("total", 3)));
    Map<String, Object> orchestration = Map.of("nodes", List.of(
        Map.of("id", "compute_1", "type", "compute", "order", 0, "config", Map.of(
            "computations", List.of(Map.of("field", "grand", "expression", "{{$source.stats.total}} * 2"))
        ))
    ));

    Map<String, Object> result = Jsons.map(OrchestrationEngine.applyOrchestration(Map.of("price", 10), orchestration, context));
    assertEquals(6.0, result.get("grand"));
  }

  @Test
  void fetchNodeStoresSourceWithoutChangingPrimaryData() {
    Map<String, Object> data = Map.of("ok", true);
    Map<String, Object> context = new LinkedHashMap<>();
    Map<String, Object> orchestration = Map.of("nodes", List.of(
        Map.of("id", "fetch_1", "type", "fetch", "order", 0, "config", Map.of("outputKey", "users", "sourceType", "http"))
    ));
    OrchestrationEngine.SourceFetcher fetcher = (config, current, ctx) -> Map.of("id", 7);

    Object result = OrchestrationEngine.applyOrchestration(data, orchestration, context, fetcher);
    assertEquals(Boolean.TRUE, Jsons.map(result).get("ok"));
    assertEquals(7, Jsons.map(Jsons.map(context.get("$sources")).get("users")).get("id"));

    Map<String, Object> traced = OrchestrationEngine.applyOrchestrationUpTo(data, orchestration, "fetch_1", new LinkedHashMap<>(), fetcher);
    assertEquals(7, Jsons.map(Jsons.map(traced.get("sources")).get("users")).get("id"));
    assertThrows(ApiException.class, () -> OrchestrationEngine.applyNode(
        Map.of(),
        Map.of("id", "fetch_bad", "type", "fetch", "config", Map.of("outputKey", "1bad")),
        new LinkedHashMap<>(),
        fetcher
    ));
  }

  @Test
  void fetchNodeConfigCarriesNodeIdForCacheKeys() {
    Map<String, Object> orchestration = Map.of("nodes", List.of(
        Map.of("id", "fetch_a", "type", "fetch", "order", 0, "config", Map.of("outputKey", "users", "sourceType", "http"))
    ));
    List<Object> received = new java.util.ArrayList<>();
    OrchestrationEngine.SourceFetcher fetcher = (config, current, ctx) -> {
      received.add(config.get("nodeId"));
      return Map.of();
    };
    OrchestrationEngine.applyOrchestration(Map.of(), orchestration, new LinkedHashMap<>(), fetcher);
    assertEquals(List.of("fetch_a"), received);
  }

  @Test
  void mapResolvesSourceAndParamRefsInFrom() {
    // 与 frontend/tests/golden-engine.test.ts 的 map resolves $source and $param refs in from 同输入同断言（钉住两侧对齐）
    Map<String, Object> context = new LinkedHashMap<>();
    context.put("$sources", Map.of("users", Map.of("total", 3, "list", List.of(Map.of("id", 1), Map.of("id", 2)))));
    context.put("tenantId", "acme");
    Map<String, Object> data = new LinkedHashMap<>();
    data.put("code", 0);
    data.put("message", "ok");
    Map<String, Object> orchestration = Map.of(
        "nodes", List.of(Map.of("id", "map_1", "type", "map", "order", 0, "config", Map.of(
            "mappings", List.of(
                Map.of("from", "$source.users.total", "to", "total"),
                Map.of("from", "$source.users.list", "to", "users"),
                Map.of("from", "$param.tenantId", "to", "tenant")
            )
        ))),
        "edges", List.of(
            Map.of("id", "e1", "source", "__input__", "target", "map_1"),
            Map.of("id", "e2", "source", "map_1", "target", "__output__")
        )
    );
    Map<String, Object> result = Jsons.map(OrchestrationEngine.applyOrchestration(data, orchestration, context));
    assertEquals(0, result.get("code"));
    assertEquals("ok", result.get("message"));
    assertEquals(3, result.get("total"));
    assertEquals(2, ((List<?>) result.get("users")).size());
    assertEquals("acme", result.get("tenant"));
  }

  @Test
  void mapSkipsMissingSourceRef() {
    // 与 frontend/tests/golden-engine.test.ts 的 map skips missing $source ref 同输入同断言
    Map<String, Object> context = new LinkedHashMap<>();
    context.put("$sources", Map.of("extra", Map.of("score", 9)));
    Map<String, Object> data = new LinkedHashMap<>();
    data.put("code", 0);
    data.put("keep", "yes");
    Map<String, Object> orchestration = Map.of(
        "nodes", List.of(Map.of("id", "map_1", "type", "map", "order", 0, "config", Map.of(
            "mappings", List.of(
                Map.of("from", "$source.extra.score", "to", "score"),
                Map.of("from", "$source.extra.missing", "to", "missing")
            )
        ))),
        "edges", List.of(
            Map.of("id", "e1", "source", "__input__", "target", "map_1"),
            Map.of("id", "e2", "source", "map_1", "target", "__output__")
        )
    );
    Map<String, Object> result = Jsons.map(OrchestrationEngine.applyOrchestration(data, orchestration, context));
    assertEquals(0, result.get("code"));
    assertEquals("yes", result.get("keep"));
    assertEquals(9, result.get("score"));
    assertFalse(result.containsKey("missing"));
  }

  @Test
  void mapArrayItemMappingCopiesFromSourceArray() {
    // 与 frontend/tests/golden-engine.test.ts 的 map array-item mapping copies from $source array 同输入同断言
    Map<String, Object> context = new LinkedHashMap<>();
    context.put("$sources", Map.of("users", Map.of("data", List.of(Map.of("name", "Alice"), Map.of("name", "Bob")))));
    Map<String, Object> orchestration = Map.of(
        "nodes", List.of(Map.of("id", "map_1", "type", "map", "order", 0, "config", Map.of(
            "mappings", List.of(Map.of("from", "$source.users.data[].name", "to", "members[].name"))
        ))),
        "edges", List.of(
            Map.of("id", "e1", "source", "__input__", "target", "map_1"),
            Map.of("id", "e2", "source", "map_1", "target", "__output__")
        )
    );
    Map<String, Object> result = Jsons.map(OrchestrationEngine.applyOrchestration(Map.of("code", 0), orchestration, context));
    assertEquals(List.of(Map.of("name", "Alice"), Map.of("name", "Bob")), result.get("members"));
  }

  @Test
  void fetchNodesAboveLimitAreRejected() {
    // 与 frontend/tests/golden-engine.test.ts 的 fetch nodes above limit are rejected 同输入同断言
    Map<String, Object> orchestration = Map.of("nodes", List.of(
        Map.of("id", "fa", "type", "fetch", "order", 0, "config", Map.of("outputKey", "a", "sourceType", "http")),
        Map.of("id", "fb", "type", "fetch", "order", 1, "config", Map.of("outputKey", "b", "sourceType", "http")),
        Map.of("id", "fc", "type", "fetch", "order", 2, "config", Map.of("outputKey", "c", "sourceType", "http"))
    ));
    ApiException ex = assertThrows(ApiException.class,
        () -> OrchestrationEngine.applyOrchestration(Map.of("ok", true), orchestration, new LinkedHashMap<>()));
    assertEquals("数据源转发节点最多支持 2 个", ex.getMessage());
  }

  @Test
  void sqlSupportExtractsVariablesAndReadonly() {
    assertEquals(List.of("tenantId", "limit"), SqlSupport.extractVariables("SELECT * FROM t WHERE tenant_id={{tenantId}} LIMIT {{limit}}"));
    SqlSupport.ensureReadonlySql("SELECT 1");
    SqlSupport.ensureReadonlySql("SHOW CREATE TABLE t");
    assertThrows(IllegalArgumentException.class, () -> SqlSupport.ensureReadonlySql("DELETE FROM t"));
    assertThrows(IllegalArgumentException.class, () -> SqlSupport.ensureReadonlySql("SELECT 1; DROP TABLE t"));
    assertThrows(IllegalArgumentException.class, () -> SqlSupport.ensureReadonlySql("SELECT * FROM t INTO OUTFILE '/tmp/x'"));
    assertThrows(IllegalArgumentException.class, () -> SqlSupport.ensureReadonlySql("WITH d AS (DELETE FROM t RETURNING *) SELECT * FROM d"));
    assertThrows(IllegalArgumentException.class, () -> SqlSupport.ensureReadonlySql("SELECT * FROM t FOR UPDATE"));
    assertThrows(IllegalArgumentException.class, () -> SqlSupport.ensureReadonlySql("SELECT * FROM t FOR SHARE"));
    assertThrows(IllegalArgumentException.class, () -> SqlSupport.ensureReadonlySql("SELECT * FROM t LOCK IN SHARE MODE"));
    assertThrows(IllegalArgumentException.class, () -> SqlSupport.ensureReadonlySql("SELECT SLEEP(10)"));
    assertThrows(IllegalArgumentException.class, () -> SqlSupport.ensureReadonlySql("SELECT pg_sleep_for('1 second')"));
    assertThrows(IllegalArgumentException.class, () -> SqlSupport.ensureReadonlySql("SELECT pg_read_file('/etc/passwd')"));
    assertThrows(IllegalArgumentException.class, () -> SqlSupport.ensureReadonlySql("SELECT lo_import('/etc/passwd')"));
    SqlSupport.ensureNl2DataGuardrails("SELECT 1");
    assertThrows(IllegalArgumentException.class, () -> SqlSupport.ensureNl2DataGuardrails("SELECT 1 -- comment"));
  }

  @Test
  void sqlCompilerRejectsUnparseableParamValues() {
    Map<String, Object> age = Map.of("key", "age", "type", "integer");
    Map<String, Object> amount = Map.of("key", "amount", "type", "number");
    Map<String, Object> active = Map.of("key", "active", "type", "boolean");

    Map<String, Object> compiled = SqlCompiler.compile(
        "mysql",
        "SELECT {{age}}, {{amount}}, {{active}}",
        List.of(),
        List.of(age, amount, active),
        Map.of("age", "18", "amount", "1.5", "active", "false")
    );
    assertEquals(List.of(18, 1.5d, false), compiled.get("values"));

    Map<String, Object> blank = SqlCompiler.compile(
        "mysql",
        "SELECT {{age}}",
        List.of(),
        List.of(age),
        Map.of("age", "  ")
    );
    List<?> blankValues = (List<?>) blank.get("values");
    assertEquals(1, blankValues.size());
    assertEquals(null, blankValues.get(0));

    IllegalArgumentException integer = assertThrows(IllegalArgumentException.class, () -> SqlCompiler.compile(
        "mysql", "SELECT {{age}}", List.of(), List.of(age), Map.of("age", "abc")));
    assertEquals("参数 age 需要整数", integer.getMessage());

    IllegalArgumentException number = assertThrows(IllegalArgumentException.class, () -> SqlCompiler.compile(
        "mysql", "SELECT {{amount}}", List.of(), List.of(amount), Map.of("amount", "nope")));
    assertEquals("参数 amount 需要数字", number.getMessage());

    IllegalArgumentException bool = assertThrows(IllegalArgumentException.class, () -> SqlCompiler.compile(
        "mysql", "SELECT {{active}}", List.of(), List.of(active), Map.of("active", "maybe")));
    assertEquals("参数 active 需要布尔值", bool.getMessage());
  }

  @Test
  void cronSupportValidatesFieldSemantics() {
    com.xinsd.apiforge.common.CronSupport.validate("0 0 2 * * ?");
    com.xinsd.apiforge.common.CronSupport.validate("*/15 0 9-17 ? * MON-FRI");
    // Quartz 扩展：L / L-n / LW / nW / n#m
    com.xinsd.apiforge.common.CronSupport.validate("0 0 0 L * ?");
    com.xinsd.apiforge.common.CronSupport.validate("0 0 0 L-3 * ?");
    com.xinsd.apiforge.common.CronSupport.validate("0 0 0 LW * ?");
    com.xinsd.apiforge.common.CronSupport.validate("0 0 0 15W * ?");
    com.xinsd.apiforge.common.CronSupport.validate("0 0 0 ? * 6#3");
    // 7 段含年份
    com.xinsd.apiforge.common.CronSupport.validate("0 0 0 * * ? *");
    com.xinsd.apiforge.common.CronSupport.validate("0 0 0 * * ? 2027-2030");
    assertThrows(IllegalArgumentException.class, () -> com.xinsd.apiforge.common.CronSupport.validate("0 0 25 * * ?"));
    assertThrows(IllegalArgumentException.class, () -> com.xinsd.apiforge.common.CronSupport.validate("0 0 2 * 13 ?"));
    assertThrows(IllegalArgumentException.class, () -> com.xinsd.apiforge.common.CronSupport.validate("0 0 2 * *"));
    // 日与周必须有一个是 ?（Quartz 规则）
    assertThrows(IllegalArgumentException.class, () -> com.xinsd.apiforge.common.CronSupport.validate("0 0 0 15 * 3"));
    // 年份段范围（1970-2099）
    assertThrows(IllegalArgumentException.class, () -> com.xinsd.apiforge.common.CronSupport.validate("0 0 0 * * ? 26"));
    assertThrows(IllegalArgumentException.class, () -> com.xinsd.apiforge.common.CronSupport.validate("0 0 0 * * ? 2100"));
  }

  @Test
  void valuesBoolTreatsNullLiteralAndUnknownAsFallback() {
    assertFalse(com.xinsd.apiforge.common.Values.bool("null", false));
    assertTrue(com.xinsd.apiforge.common.Values.bool("null", true));
    assertTrue(com.xinsd.apiforge.common.Values.bool("yes", false));
    assertFalse(com.xinsd.apiforge.common.Values.bool("off", true));
    assertTrue(com.xinsd.apiforge.common.Values.bool("1", false));
    assertEquals(false, com.xinsd.apiforge.common.Values.bool("garbage", false));
  }

  @Test
  void mongoCountNormalizesToCommand() {
    Map<String, Object> normalized = Jsons.map(
        Jsons.parse(MongoQueryCompat.normalizeMongoQueryText("db.users.countDocuments({\"status\":\"active\"})"))
    );
    assertEquals("count", normalized.get("operation"));
    assertEquals("users", normalized.get("collection"));
    assertEquals(Map.of("status", "active"), Jsons.map(normalized.get("filter")));
  }

  @Test
  void redisKeyRuleResolvesJsonPath() {
    Map<String, Object> params = Map.of("user", Map.of("id", 9), "tenantId", "acme");
    String key = RedisKeys.buildCacheKey("fwd", "{{tenantId}}:{{user.id}}", params);
    assertTrue(key.startsWith("fwd:acme:9:"));
    assertEquals(32, key.substring("fwd:acme:9:".length()).length());
    Map<String, Object> otherRole = Map.of("user", Map.of("id", 9, "role", "admin"), "tenantId", "acme");
    assertNotEquals(key, RedisKeys.buildCacheKey("fwd", "{{tenantId}}:{{user.id}}", otherRole));
    assertNotEquals(
        RedisKeys.buildCacheKey("fwd", "{{left}}:{{right}}", Map.of("left", "a", "right", "b:c")),
        RedisKeys.buildCacheKey("fwd", "{{left}}:{{right}}", Map.of("left", "a:b", "right", "c"))
    );
  }

  @Test
  void cryptoRoundTripAndRedact() {
    CryptoService crypto = new CryptoService("unit-test-crypto-key-0123456789abcdef");
    String encrypted = crypto.encrypt("secret-value");
    assertTrue(encrypted.startsWith("enc:"));
    assertEquals("secret-value", crypto.decrypt(encrypted));
    assertTrue(crypto.redact("password=hunter2").contains("***"));
  }

  @Test
  void ssrfBlocksLoopbackAndNonHttp() {
    SsrfGuard guard = new SsrfGuard(false, "");
    assertThrows(RuntimeException.class, () -> guard.validate("ftp://example.com"));
    assertThrows(RuntimeException.class, () -> guard.validate("http://127.0.0.1/"));
    assertThrows(RuntimeException.class, () -> guard.validate("http://metadata.google.internal/"));
  }

  @Test
  void pathParamsReplaceDoubleBraceTemplates() {
    String resolved = com.xinsd.apiforge.integration.VariableResolver.substitutePathParams(
        "{\"ok\":true,\"id\":\"{{id}}\"}",
        Map.of("id", "42")
    );
    assertEquals("{\"ok\":true,\"id\":\"42\"}", resolved);
  }
}

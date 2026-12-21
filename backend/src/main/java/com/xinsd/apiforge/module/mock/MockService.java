package com.xinsd.apiforge.module.mock;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Ids;
import com.xinsd.apiforge.common.JsonColumns;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.RouteCache;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.module.mock.dto.MockRequest;
import com.xinsd.apiforge.module.mock.dto.MockResponse;
import com.xinsd.apiforge.module.mock.dto.MockSummary;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class MockService {
  private final MockMapper mockMapper;
  private final com.xinsd.apiforge.module.dependency.DependencyService dependencyService;
  /** /mock 运行时按此匹配，增删改后失效 */
  private final RouteCache<MockRecord> routeCache;

  public MockService(MockMapper mockMapper, com.xinsd.apiforge.module.dependency.DependencyService dependencyService) {
    this.dependencyService = dependencyService;
    this.mockMapper = mockMapper;
    // /mock 只在管理进程内运行，写路径 evict 同进程生效；TTL 仅为兜底（/open 的官方路由缓存才跨进程，仍用默认 2s）
    this.routeCache = new RouteCache<>(mockMapper::findAll, 60_000L);
  }

  public List<MockSummary> listSummary() {
    List<MockSummary> result = new ArrayList<>();
    for (MockRecord record : routeCache.get()) {
      result.add(toSummary(record));
    }
    return result;
  }

  public List<MockRecord> listEnabled() {
    return routeCache.get().stream().filter(item -> item.getEnabled() != null && item.getEnabled() == 1).toList();
  }

  public MockResponse get(String id) {
    MockRecord record = mockMapper.findById(id);
    if (record == null) {
      throw ApiException.notFound("Mock not found");
    }
    return toEntity(record);
  }

  public MockRecord getRecord(String id) {
    return mockMapper.findById(id);
  }

  public MockResponse create(MockRequest request) {
    Map<String, Object> body = present(request);
    if (body.get("action") != null && "toggle".equals(String.valueOf(body.get("action"))) && body.get("id") != null) {
      return toggle(String.valueOf(body.get("id")));
    }
    if (blank(body.get("name")) || blank(body.get("path")) || blank(body.get("method"))) {
      throw ApiException.badRequest("name, path, and method are required");
    }
    MockRecord record = fromBody(new MockRecord(), body, true);
    ensurePathAvailable(record.getPath(), null);
    record.setId(Ids.nanoid());
    String now = Ids.nowIso();
    record.setCreatedAt(now);
    record.setUpdatedAt(now);
    mockMapper.insert(record);
    routeCache.evict();
    return toEntity(mockMapper.findById(record.getId()));
  }

  public MockResponse update(String id, MockRequest request) {
    Map<String, Object> body = present(request);
    MockRecord existing = mockMapper.findById(id);
    if (existing == null) {
      throw ApiException.notFound("Mock not found");
    }
    MockRecord next = fromBody(existing, body, false);
    ensurePathAvailable(next.getPath(), id);
    next.setUpdatedAt(Ids.nowIso());
    mockMapper.update(next);
    routeCache.evict();
    return toEntity(mockMapper.findById(id));
  }

  /** 自定义地址全局唯一：同一路径不允许存在多条 Mock（排除自身） */
  private void ensurePathAvailable(String path, String excludeId) {
    String normalized = path == null ? "" : path.trim();
    for (MockRecord item : mockMapper.findAll()) {
      if (excludeId != null && excludeId.equals(item.getId())) {
        continue;
      }
      if (item.getPath() != null && item.getPath().trim().equals(normalized)) {
        throw ApiException.badRequest("接口地址 " + normalized + " 已存在（" + item.getName() + "），请修改后重试");
      }
    }
  }

  public void delete(String id) {
    dependencyService.requireApiDeletable("mock", id);
    if (mockMapper.delete(id) == 0) {
      throw ApiException.notFound("Mock not found");
    }
    routeCache.evict();
  }

  /**
   * OpenAPI 3 文档导入（M2）：解析 paths 下全部 operation，逐条生成 Mock 草稿。
   * 响应样例优先取 example/examples，其次按 schema 合成占位结构；路径冲突的条目跳过并说明原因。
   */
  public Map<String, Object> importOpenApi(String content, String groupName) {
    if (content == null || content.isBlank()) {
      throw ApiException.badRequest("请粘贴 OpenAPI 3 文档内容（JSON 或 YAML）");
    }
    Map<String, Object> doc = parseOpenApi(content);
    Map<String, Object> paths = Jsons.map(doc.get("paths"));
    if (paths == null || paths.isEmpty()) {
      throw ApiException.badRequest("未识别到 OpenAPI 3 的 paths 定义，请确认文档版本为 3.x");
    }
    String group = groupName == null || groupName.isBlank() ? "导入 OpenAPI" : groupName.trim();
    List<Map<String, Object>> created = new ArrayList<>();
    List<Map<String, Object>> skipped = new ArrayList<>();
    for (Map.Entry<String, Object> pathEntry : paths.entrySet()) {
      String path = String.valueOf(pathEntry.getKey());
      Object operations = pathEntry.getValue();
      if (!(operations instanceof Map<?, ?>)) continue;
      for (String method : List.of("get", "post", "put", "patch", "delete", "head", "options")) {
        Object operation = Jsons.map(operations).get(method);
        if (!(operation instanceof Map<?, ?>)) continue;
        Map<String, Object> op = Jsons.map(operation);
        try {
          MockRecord record = mockFromOperation(op, method, path, group);
          ensurePathAvailable(record.getPath(), null);
          record.setId(Ids.nanoid());
          String now = Ids.nowIso();
          record.setCreatedAt(now);
          record.setUpdatedAt(now);
          mockMapper.insert(record);
          routeCache.evict();
          Map<String, Object> summary = new LinkedHashMap<>();
          summary.put("id", record.getId());
          summary.put("name", record.getName());
          summary.put("method", record.getMethod());
          summary.put("path", record.getPath());
          created.add(summary);
        } catch (RuntimeException e) {
          Map<String, Object> note = new LinkedHashMap<>();
          note.put("method", method.toUpperCase());
          note.put("path", path);
          note.put("reason", e.getMessage());
          skipped.add(note);
        }
      }
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("created", created);
    result.put("skipped", skipped);
    return result;
  }

  private MockRecord mockFromOperation(Map<String, Object> operation, String method, String path, String group) {
    MockRecord record = new MockRecord();
    String name = firstNonBlank(
        Values.str(operation.get("summary"), ""),
        Values.str(operation.get("operationId"), ""),
        method.toUpperCase() + " " + path);
    record.setName(name.length() > 255 ? name.substring(0, 255) : name);
    record.setPath(path.startsWith("/") ? path : "/" + path);
    record.setMethod(method.toUpperCase());
    record.setDescription("");
    record.setEnabled(1);
    record.setRequestHeaders(JsonColumns.writeList(headerParams(operation)));
    record.setRequestParams(JsonColumns.writeList(queryParams(operation)));
    record.setRequestBody(requestBodyOf(operation, method));
    ResponseSample response = responseOf(operation);
    record.setResponseStatus(response.status());
    record.setResponseHeaders("[]");
    record.setResponseBody(response.body());
    record.setResponseDelay(0);
    record.setIsStream(0);
    record.setStreamConfig(Jsons.write(Map.of("chunkDelay", 100, "chunks", List.of())));
    record.setScenarios("[]");
    record.setApiGroup(group);
    return record;
  }

  private static List<Object> queryParams(Map<String, Object> operation) {
    return parametersOf(operation, "query");
  }

  private static List<Object> headerParams(Map<String, Object> operation) {
    return parametersOf(operation, "header");
  }

  private static List<Object> parametersOf(Map<String, Object> operation, String location) {
    List<Object> result = new ArrayList<>();
    List<Object> parameters = Jsons.list(operation.get("parameters"));
    if (parameters == null) {
      return result;
    }
    for (Object item : parameters) {
      Map<String, Object> parameter = Jsons.map(item);
      if (parameter == null || !location.equals(Values.str(parameter.get("in"), ""))) continue;
      String key = Values.str(parameter.get("name"), "");
      if (key.isEmpty()) continue;
      Map<String, Object> entry = new LinkedHashMap<>();
      entry.put("key", key);
      entry.put("value", "");
      result.add(entry);
    }
    return result;
  }

  /** 请求体：取 application/json 的 example/examples，其次按 schema 合成；GET/HEAD 无请求体 */
  private static String requestBodyOf(Map<String, Object> operation, String method) {
    if ("GET".equalsIgnoreCase(method) || "HEAD".equalsIgnoreCase(method)) {
      return null;
    }
    Map<String, Object> requestBody = Jsons.map(operation.get("requestBody"));
    if (requestBody == null) {
      return null;
    }
    Map<String, Object> json = jsonContent(Jsons.map(requestBody.get("content")));
    if (json == null) {
      return null;
    }
    return sampleOf(json);
  }

  private record ResponseSample(Integer status, String body) {}

  private static ResponseSample responseOf(Map<String, Object> operation) {
    Map<String, Object> responses = Jsons.map(operation.get("responses"));
    if (responses == null) {
      return new ResponseSample(200, "{}");
    }
    for (String code : List.of("200", "201", "202", "204", "default")) {
      Map<String, Object> response = Jsons.map(responses.get(code));
      if (response == null || response.isEmpty()) continue;
      Map<String, Object> json = jsonContent(Jsons.map(response.get("content")));
      if (json == null) {
        continue;
      }
      String sample = sampleOf(json);
      if (sample != null) {
        return new ResponseSample(code.equals("default") ? 200 : safeStatus(code), sample);
      }
    }
    return new ResponseSample(200, "{}");
  }

  /** 取 content 中第一个 JSON 类媒体类型（application/json、*+json）；content 缺失或非对象返回 null */
  private static Map<String, Object> jsonContent(Map<String, Object> content) {
    if (content == null || content.isEmpty()) {
      return null;
    }
    for (Map.Entry<String, Object> entry : content.entrySet()) {
      if (String.valueOf(entry.getKey()).toLowerCase().contains("json")
          && entry.getValue() instanceof Map<?, ?> media) {
        return Jsons.map(media);
      }
    }
    return null;
  }

  /** 媒体对象 → 样例 JSON 字符串：example > examples 首项 > schema 合成 */
  private static String sampleOf(Map<String, Object> media) {
    if (media == null) {
      return null;
    }
    if (media.containsKey("example")) {
      return Jsons.writePretty(media.get("example"));
    }
    Map<String, Object> examples = Jsons.map(media.get("examples"));
    if (examples != null) {
      for (Object value : examples.values()) {
        Map<String, Object> example = Jsons.map(value);
        if (example != null && example.containsKey("value")) {
          return Jsons.writePretty(example.get("value"));
        }
      }
    }
    Object schema = media.get("schema");
    if (schema instanceof Map<?, ?> schemaMap) {
      Object synthesized = sampleValue(Jsons.map(schemaMap), 4);
      return synthesized == null ? null : Jsons.writePretty(synthesized);
    }
    return null;
  }

  /** 按 schema 类型合成占位样例：object 递归属性、array 取一项、标量给零值/空串 */
  private static Object sampleValue(Map<String, Object> schema, int depth) {
    if (schema == null || depth <= 0) {
      return null;
    }
    if (schema.containsKey("example")) {
      return schema.get("example");
    }
    String type = Values.str(schema.get("type"), "");
    if ("object".equals(type) || (type.isEmpty() && schema.containsKey("properties"))) {
      Map<String, Object> out = new LinkedHashMap<>();
      Map<String, Object> properties = Jsons.map(schema.get("properties"));
      if (properties != null) {
        for (Map.Entry<String, Object> entry : properties.entrySet()) {
          Object child = entry.getValue();
          if (child instanceof Map<?, ?> childMap) {
            Object value = sampleValue(Jsons.map(child), depth - 1);
            if (value != null) {
              out.put(String.valueOf(entry.getKey()), value);
            }
          }
        }
      }
      return out;
    }
    if ("array".equals(type)) {
      Object items = schema.get("items");
      if (items instanceof Map<?, ?> itemMap) {
        Object first = sampleValue(Jsons.map(itemMap), depth - 1);
        List<Object> list = new ArrayList<>();
        if (first != null) {
          list.add(first);
        }
        return list;
      }
      return List.of();
    }
    if ("integer".equals(type) || "number".equals(type)) {
      return 0;
    }
    if ("boolean".equals(type)) {
      return false;
    }
    List<Object> enumList = Jsons.list(schema.get("enum"));
    Object enumFirst = enumList == null ? null : enumList.stream().findFirst().orElse(null);
    return enumFirst != null ? enumFirst : "";
  }

  private static Integer safeStatus(String code) {
    try {
      return Integer.valueOf(code);
    } catch (NumberFormatException e) {
      return 200;
    }
  }

  private static String firstNonBlank(String... candidates) {
    for (String candidate : candidates) {
      if (candidate != null && !candidate.isBlank()) {
        return candidate;
      }
    }
    return "";
  }

  /** JSON 直接解析；否则按 YAML 解析（OpenAPI 文档常见形态） */
  private static Map<String, Object> parseOpenApi(String content) {
    String trimmed = content.trim();
    if (trimmed.startsWith("{")) {
      try {
        return Jsons.map(Jsons.parse(trimmed));
      } catch (RuntimeException e) {
        throw ApiException.badRequest("文档不是合法的 JSON：" + e.getMessage());
      }
    }
    try {
      Object loaded = new org.yaml.snakeyaml.Yaml().load(trimmed);
      return Jsons.map(loaded);
    } catch (RuntimeException e) {
      throw ApiException.badRequest("文档不是合法的 YAML：" + e.getMessage());
    }
  }

  public MockResponse toggle(String id) {
    MockRecord existing = mockMapper.findById(id);
    if (existing == null) {
      throw ApiException.notFound("Mock not found");
    }
    existing.setEnabled(existing.getEnabled() != null && existing.getEnabled() == 1 ? 0 : 1);
    existing.setUpdatedAt(Ids.nowIso());
    mockMapper.update(existing);
    routeCache.evict();
    return toEntity(mockMapper.findById(id));
  }

  private Map<String, Object> present(MockRequest request) {
    Map<String, Object> body = new LinkedHashMap<>();
    if (request.action() != null) body.put("action", request.action());
    if (request.id() != null) body.put("id", request.id());
    if (request.name() != null) body.put("name", request.name());
    if (request.path() != null) body.put("path", request.path());
    if (request.method() != null) body.put("method", request.method());
    if (request.description() != null) body.put("description", request.description());
    if (request.enabled() != null) body.put("enabled", request.enabled());
    if (request.requestHeaders() != null) body.put("requestHeaders", request.requestHeaders());
    if (request.requestParams() != null) body.put("requestParams", request.requestParams());
    if (request.requestBody() != null) body.put("requestBody", request.requestBody());
    if (request.responseStatus() != null) body.put("responseStatus", request.responseStatus());
    if (request.responseHeaders() != null) body.put("responseHeaders", request.responseHeaders());
    if (request.responseBody() != null) body.put("responseBody", request.responseBody());
    if (request.responseDelay() != null) body.put("responseDelay", request.responseDelay());
    if (request.isStream() != null) body.put("isStream", request.isStream());
    if (request.streamConfig() != null) body.put("streamConfig", request.streamConfig());
    if (request.scenarios() != null) body.put("scenarios", request.scenarios());
    if (request.apiGroup() != null) body.put("apiGroup", request.apiGroup());
    return body;
  }

  public MockResponse toEntity(MockRecord record) {
    return new MockResponse(
        record.getId(),
        record.getName(),
        record.getPath(),
        record.getMethod(),
        record.getDescription() == null ? "" : record.getDescription(),
        record.getEnabled() != null && record.getEnabled() == 1,
        JsonColumns.list(record.getRequestHeaders()),
        JsonColumns.list(record.getRequestParams()),
        record.getRequestBody(),
        record.getResponseStatus(),
        JsonColumns.list(record.getResponseHeaders()),
        record.getResponseBody(),
        record.getResponseDelay(),
        record.getIsStream() != null && record.getIsStream() == 1,
        JsonColumns.object(record.getStreamConfig()),
        JsonColumns.list(record.getScenarios()),
        record.getApiGroup() == null ? "未分组" : record.getApiGroup(),
        record.getCreatedAt(),
        record.getUpdatedAt()
    );
  }

  private MockSummary toSummary(MockRecord record) {
    return new MockSummary(
        record.getId(),
        record.getName(),
        record.getPath(),
        record.getMethod(),
        record.getDescription() == null ? "" : record.getDescription(),
        record.getEnabled() != null && record.getEnabled() == 1,
        record.getIsStream() != null && record.getIsStream() == 1,
        record.getResponseDelay(),
        record.getApiGroup() == null ? "未分组" : record.getApiGroup(),
        record.getCreatedAt(),
        record.getUpdatedAt()
    );
  }

  private MockRecord fromBody(MockRecord record, Map<String, Object> body, boolean creating) {
    if (creating || body.containsKey("name")) record.setName(String.valueOf(body.getOrDefault("name", record.getName())));
    if (creating || body.containsKey("path")) {
      String path = String.valueOf(body.getOrDefault("path", record.getPath()));
      record.setPath(path.startsWith("/") ? path : "/" + path);
    }
    if (creating || body.containsKey("method")) {
      record.setMethod(String.valueOf(body.getOrDefault("method", record.getMethod() == null ? "GET" : record.getMethod())).toUpperCase());
    }
    if (creating || body.containsKey("description")) record.setDescription(String.valueOf(body.getOrDefault("description", record.getDescription() == null ? "" : record.getDescription())));
    if (creating || body.containsKey("enabled")) record.setEnabled(asBool(body.get("enabled"), creating || record.getEnabled() == null || record.getEnabled() == 1) ? 1 : 0);
    if (creating || body.containsKey("requestHeaders")) record.setRequestHeaders(JsonColumns.writeList(body.getOrDefault("requestHeaders", JsonColumns.list(record.getRequestHeaders()))));
    if (creating || body.containsKey("requestParams")) record.setRequestParams(JsonColumns.writeList(body.getOrDefault("requestParams", JsonColumns.list(record.getRequestParams()))));
    if (creating || body.containsKey("requestBody")) record.setRequestBody(body.get("requestBody") == null ? record.getRequestBody() : String.valueOf(body.get("requestBody")));
    if (creating || body.containsKey("responseStatus")) record.setResponseStatus(asInt(body.get("responseStatus"), record.getResponseStatus() == null ? 200 : record.getResponseStatus()));
    if (creating || body.containsKey("responseHeaders")) record.setResponseHeaders(JsonColumns.writeList(body.getOrDefault("responseHeaders", JsonColumns.list(record.getResponseHeaders()))));
    if (creating || body.containsKey("responseBody")) record.setResponseBody(String.valueOf(body.getOrDefault("responseBody", record.getResponseBody() == null ? "{}" : record.getResponseBody())));
    if (creating || body.containsKey("responseDelay")) record.setResponseDelay(asInt(body.get("responseDelay"), record.getResponseDelay() == null ? 0 : record.getResponseDelay()));
    if (creating || body.containsKey("isStream")) record.setIsStream(asBool(body.get("isStream"), record.getIsStream() != null && record.getIsStream() == 1) ? 1 : 0);
    if (creating || body.containsKey("streamConfig")) record.setStreamConfig(JsonColumns.writeObject(body.getOrDefault("streamConfig", JsonColumns.object(record.getStreamConfig()).isEmpty() ? Map.of("chunkDelay", 100, "chunks", List.of()) : JsonColumns.object(record.getStreamConfig()))));
    if (creating || body.containsKey("scenarios")) {
      Object raw = body.containsKey("scenarios") ? validateScenarios(body.get("scenarios")) : JsonColumns.list(record.getScenarios());
      record.setScenarios(JsonColumns.writeList(raw));
    }
    if (creating || body.containsKey("apiGroup")) record.setApiGroup(String.valueOf(body.getOrDefault("apiGroup", record.getApiGroup() == null ? "未分组" : record.getApiGroup())));
    if (creating) {
      if (record.getEnabled() == null) record.setEnabled(1);
      if (record.getResponseStatus() == null) record.setResponseStatus(200);
      if (record.getResponseDelay() == null) record.setResponseDelay(0);
      if (record.getIsStream() == null) record.setIsStream(0);
      if (record.getRequestHeaders() == null) record.setRequestHeaders("[]");
      if (record.getRequestParams() == null) record.setRequestParams("[]");
      if (record.getResponseHeaders() == null) record.setResponseHeaders("[]");
      if (record.getResponseBody() == null) record.setResponseBody("{}");
      if (record.getStreamConfig() == null) record.setStreamConfig(Jsons.write(Map.of("chunkDelay", 100, "chunks", List.of())));
      if (record.getScenarios() == null) record.setScenarios("[]");
      if (record.getApiGroup() == null) record.setApiGroup("未分组");
      if (record.getDescription() == null) record.setDescription("");
    }
    return record;
  }

  /** 场景规则校验（N1）：按 priority 升序首个命中者生效；至少要有一条匹配条件，避免「永远命中」的歧义场景 */
  private List<Object> validateScenarios(Object raw) {
    List<Object> scenarios = com.xinsd.apiforge.common.Values.list(raw);
    if (scenarios.size() > 50) {
      throw ApiException.badRequest("场景数量不能超过 50 个");
    }
    List<Object> validated = new ArrayList<>();
    for (Object item : scenarios) {
      Map<String, Object> scenario = Jsons.map(item);
      if (scenario.isEmpty()) {
        continue;
      }
      String name = com.xinsd.apiforge.common.Values.trim(scenario.get("name"), "");
      if (name.isEmpty()) {
        throw ApiException.badRequest("场景名称不能为空");
      }
      Integer priority = com.xinsd.apiforge.common.Values.integerOrNull(scenario.get("priority"));
      // match 缺失时 Jsons.map 返回 null：交给下面的「至少一个匹配条件」校验，不能掉成空指针 500
      Map<String, Object> match = Jsons.map(scenario.get("match"));
      if (match == null) {
        match = new LinkedHashMap<>();
      }
      Map<String, Object> headers = stringMap(match.get("headers"), "场景请求头匹配");
      Map<String, Object> params = stringMap(match.get("params"), "场景参数匹配");
      String bodyContains = com.xinsd.apiforge.common.Values.str(match.get("bodyContains"), "");
      if (headers.isEmpty() && params.isEmpty() && bodyContains.isBlank()) {
        throw ApiException.badRequest("场景「" + name + "」至少要配置一个匹配条件（请求头/参数/请求体包含）");
      }
      Integer status = com.xinsd.apiforge.common.Values.integerOrNull(scenario.get("status"));
      if (status != null && (status < 100 || status > 599)) {
        throw ApiException.badRequest("场景「" + name + "」的状态码需在 100~599 之间");
      }
      String responseBody = scenario.get("body") == null ? "" : String.valueOf(scenario.get("body"));
      if (responseBody.length() > 512 * 1024) {
        throw ApiException.badRequest("场景「" + name + "」的响应体过大（上限 512KB）");
      }
      Map<String, Object> next = new LinkedHashMap<>();
      next.put("name", name.length() > 100 ? name.substring(0, 100) : name);
      next.put("priority", priority == null || priority < 0 ? 0 : priority);
      Map<String, Object> matchOut = new LinkedHashMap<>();
      matchOut.put("headers", headers);
      matchOut.put("params", params);
      matchOut.put("bodyContains", bodyContains);
      next.put("match", matchOut);
      next.put("status", status);
      next.put("body", responseBody);
      validated.add(next);
    }
    return validated;
  }

  /** 场景匹配键值对：非空键才收录，单场景最多 20 条；headers/params 任一未配置（如只配了请求头）视为空 */
  private static Map<String, Object> stringMap(Object raw, String label) {
    Map<String, Object> out = new LinkedHashMap<>();
    Map<String, Object> values = Jsons.map(raw);
    if (values == null) {
      return out;
    }
    int count = 0;
    for (Map.Entry<String, Object> entry : values.entrySet()) {
      String key = String.valueOf(entry.getKey());
      if (key.isBlank() || "null".equals(key)) {
        continue;
      }
      if (++count > 20) {
        throw ApiException.badRequest(label + "最多 20 条");
      }
      out.put(key, entry.getValue() == null ? "" : String.valueOf(entry.getValue()));
    }
    return out;
  }

  private boolean blank(Object value) {
    return value == null || String.valueOf(value).isBlank();
  }

  private boolean asBool(Object value, boolean fallback) {
    if (value == null) return fallback;
    if (value instanceof Boolean bool) return bool;
    return !"false".equalsIgnoreCase(String.valueOf(value)) && !"0".equals(String.valueOf(value));
  }

  private int asInt(Object value, int fallback) {
    if (value instanceof Number number) return number.intValue();
    try {
      return value == null ? fallback : Integer.parseInt(String.valueOf(value));
    } catch (Exception e) {
      return fallback;
    }
  }
}

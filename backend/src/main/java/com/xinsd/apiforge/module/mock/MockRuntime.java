package com.xinsd.apiforge.module.mock;

import com.xinsd.apiforge.common.JsonColumns;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.integration.JsonBodyMatcher;
import com.xinsd.apiforge.integration.PathMatcher;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class MockRuntime {
  /** scenario：命中的场景规则（null=默认响应） */
  public record Match(MockRecord mock, Map<String, String> pathParams, Map<String, Object> scenario) {}

  public static Match find(List<MockRecord> mocks, String method, String path, Map<String, String> headers, Map<String, String> params, Object body) {
    for (MockRecord mock : mocks) {
      if (!method.equalsIgnoreCase(mock.getMethod()) && !"*".equals(mock.getMethod())) {
        continue;
      }
      PathMatcher.MatchResult pathResult = PathMatcher.match(mock.getPath(), path);
      if (!pathResult.matched()) {
        continue;
      }
      if (!matchPairs(JsonColumns.list(mock.getRequestHeaders()), headers, true)) {
        continue;
      }
      if (!matchPairs(JsonColumns.list(mock.getRequestParams()), params, false)) {
        continue;
      }
      if (!JsonBodyMatcher.matchConfiguredJsonBody(mock.getRequestBody(), body)) {
        continue;
      }
      return new Match(mock, pathResult.params(), matchScenario(mock, headers, params, body));
    }
    return null;
  }

  /** 场景匹配（N1）：按 priority 升序找首个命中场景；无命中返回 null，回落默认响应 */
  public static Map<String, Object> matchScenario(MockRecord mock, Map<String, String> headers, Map<String, String> params, Object body) {
    List<Map<String, Object>> scenarios = new ArrayList<>();
    for (Object item : JsonColumns.list(mock.getScenarios())) {
      scenarios.add(Jsons.map(item));
    }
    scenarios.sort(java.util.Comparator.comparingInt(
        scenario -> com.xinsd.apiforge.common.Values.integer(scenario.get("priority"), 0)));
    String bodyText = body == null ? "" : (body instanceof String text ? text : Jsons.write(body));
    for (Map<String, Object> scenario : scenarios) {
      Map<String, Object> match = Jsons.map(scenario.get("match"));
      Map<String, Object> configured = match == null ? Map.of() : match;
      if (matchMap(Jsons.map(configured.get("headers")), headers, true)
          && matchMap(Jsons.map(configured.get("params")), params, false)
          && matchBodyContains(configured.get("bodyContains"), bodyText)) {
        return scenario;
      }
    }
    return null;
  }

  private static boolean matchMap(Map<String, Object> configured, Map<String, String> actual, boolean headers) {
    if (configured == null || configured.isEmpty()) {
      return true;
    }
    Map<String, String> normalized = new LinkedHashMap<>();
    if (actual != null) {
      actual.forEach((key, value) -> normalized.put(headers ? key.toLowerCase() : key, value));
    }
    for (Map.Entry<String, Object> entry : configured.entrySet()) {
      String expected = String.valueOf(entry.getValue() == null ? "" : entry.getValue());
      String actualValue = normalized.get(headers ? entry.getKey().toLowerCase() : entry.getKey());
      if (!expected.equals(actualValue == null ? "" : actualValue)) {
        return false;
      }
    }
    return true;
  }

  private static boolean matchBodyContains(Object expected, String bodyText) {
    String needle = expected == null ? "" : String.valueOf(expected);
    if (needle.isBlank()) {
      return true;
    }
    return bodyText.contains(needle);
  }

  private static boolean matchPairs(List<Object> configured, Map<String, String> actual, boolean headers) {
    if (configured == null || configured.isEmpty()) {
      return true;
    }
    Map<String, String> normalized = new LinkedHashMap<>();
    if (actual != null) {
      actual.forEach((key, value) -> normalized.put(headers ? key.toLowerCase() : key, value));
    }
    for (Object item : configured) {
      Map<String, Object> map = com.xinsd.apiforge.common.Jsons.map(item);
      String key = String.valueOf(map.getOrDefault("key", ""));
      String value = String.valueOf(map.getOrDefault("value", ""));
      if (key.isBlank() || "null".equals(key) || value.isBlank() || "null".equals(value)) {
        continue;
      }
      String actualValue = normalized.get(headers ? key.toLowerCase() : key);
      if (!value.equals(actualValue)) {
        return false;
      }
    }
    return true;
  }

  /**
   * 按 mock 配置渲染响应（分组变量 + 路径参数替换、延迟、流式）。
   * MockController 的 /mock 运行时与正式接口的快照执行共用此入口。
   */
  public ResponseEntity<?> respond(MockRecord mock, Map<String, String> pathParams, List<Map<String, Object>> groupVars) throws InterruptedException {
    return respond(mock, pathParams, groupVars, null);
  }

  /**
   * 场景化响应：scenario 命中时以场景的 status/body 渲染（同样走变量与路径参数替换）；
   * 场景不支持流式（body 为空回落 "{}"），其余行为与默认响应一致。
   */
  public ResponseEntity<?> respond(MockRecord mock, Map<String, String> pathParams, List<Map<String, Object>> groupVars,
                                   Map<String, Object> scenario) throws InterruptedException {
    if (scenario != null) {
      if (mock.getResponseDelay() != null && mock.getResponseDelay() > 0) {
        Thread.sleep(Math.min(mock.getResponseDelay(), 10_000));
      }
      Map<String, String> scenarioHeaders = new LinkedHashMap<>();
      for (Object item : JsonColumns.list(mock.getResponseHeaders())) {
        Map<String, Object> header = Jsons.map(item);
        String key = String.valueOf(header.getOrDefault("key", ""));
        String value = com.xinsd.apiforge.integration.VariableResolver.resolve(String.valueOf(header.getOrDefault("value", "")), groupVars);
        if (!key.isBlank() && !"null".equals(key)) {
          scenarioHeaders.put(key, value);
        }
      }
      String body = com.xinsd.apiforge.integration.VariableResolver.resolve(
          String.valueOf(scenario.getOrDefault("body", "")), groupVars);
      body = com.xinsd.apiforge.integration.VariableResolver.substitutePathParams(body, pathParams);
      int status = com.xinsd.apiforge.common.Values.integer(scenario.get("status"),
          mock.getResponseStatus() == null ? 200 : mock.getResponseStatus());
      return toResponse(body, status, scenarioHeaders);
    }
    return respondDefault(mock, pathParams, groupVars);
  }

  private ResponseEntity<?> respondDefault(MockRecord mock, Map<String, String> pathParams, List<Map<String, Object>> groupVars) throws InterruptedException {
    if (mock.getResponseDelay() != null && mock.getResponseDelay() > 0) {
      // 服务端上限 10s，防止恶意大延迟占满线程池
      Thread.sleep(Math.min(mock.getResponseDelay(), 10_000));
    }
    Map<String, Object> streamConfig = JsonColumns.object(mock.getStreamConfig());
    List<Object> chunks = com.xinsd.apiforge.common.Values.list(streamConfig.get("chunks"));
    Map<String, String> responseHeaders = new LinkedHashMap<>();
    for (Object item : JsonColumns.list(mock.getResponseHeaders())) {
      Map<String, Object> header = com.xinsd.apiforge.common.Jsons.map(item);
      String key = String.valueOf(header.getOrDefault("key", ""));
      String value = com.xinsd.apiforge.integration.VariableResolver.resolve(String.valueOf(header.getOrDefault("value", "")), groupVars);
      if (!key.isBlank() && !"null".equals(key)) {
        responseHeaders.put(key, value);
      }
    }
    if (mock.getIsStream() != null && mock.getIsStream() == 1 && !chunks.isEmpty()) {
      List<Object> resolved = new ArrayList<>();
      for (Object chunk : chunks) {
        String text = com.xinsd.apiforge.integration.VariableResolver.resolve(String.valueOf(chunk), groupVars);
        text = com.xinsd.apiforge.integration.VariableResolver.substitutePathParams(text, pathParams);
        resolved.add(text);
      }
      int delay = com.xinsd.apiforge.common.Values.integer(streamConfig.get("chunkDelay"), 0);
      return stream(resolved, Math.min(delay, 10_000), mock.getResponseStatus() == null ? 200 : mock.getResponseStatus(), responseHeaders);
    }
    String responseBody = com.xinsd.apiforge.integration.VariableResolver.resolve(mock.getResponseBody() == null ? "{}" : mock.getResponseBody(), groupVars);
    responseBody = com.xinsd.apiforge.integration.VariableResolver.substitutePathParams(responseBody, pathParams);
    return toResponse(responseBody, mock.getResponseStatus() == null ? 200 : mock.getResponseStatus(), responseHeaders);
  }

  public ResponseEntity<?> toResponse(String body, int status, Map<String, String> headers) {
    // 用户配置的 Content-Type 优先（builder 的 contentType 会整体替换，需从 headers 剔除防重复）；缺失时按体内容给默认
    String configured = configuredContentType(headers);
    Map<String, String> effectiveHeaders = new java.util.LinkedHashMap<>();
    headers.forEach((key, value) -> {
      if (!"content-type".equalsIgnoreCase(key)) {
        effectiveHeaders.put(key, value);
      }
    });
    try {
      Object json = Jsons.MAPPER.readValue(body, Object.class);
      return ResponseEntity.status(status).headers(http -> effectiveHeaders.forEach(http::add))
          .contentType(configured == null ? MediaType.APPLICATION_JSON : MediaType.parseMediaType(configured))
          .body(json);
    } catch (Exception e) {
      return ResponseEntity.status(status)
          .headers(http -> effectiveHeaders.forEach(http::add))
          .contentType(configured == null ? MediaType.TEXT_PLAIN : MediaType.parseMediaType(configured))
          .body(body);
    }
  }

  private static String configuredContentType(Map<String, String> headers) {
    for (Map.Entry<String, String> entry : headers.entrySet()) {
      String value = entry.getValue();
      if ("content-type".equalsIgnoreCase(entry.getKey()) && value != null && !value.isBlank() && !"null".equals(value)) {
        return value;
      }
    }
    return null;
  }

  public ResponseEntity<StreamingResponseBody> stream(List<Object> chunks, int delay, int status, Map<String, String> headers) {
    StreamingResponseBody stream = output -> {
      for (int i = 0; i < chunks.size(); i++) {
        String chunk = String.valueOf(chunks.get(i));
        output.write(("data: " + chunk + "\n\n").getBytes(StandardCharsets.UTF_8));
        output.flush();
        if (i < chunks.size() - 1 && delay > 0) {
          // 延迟切片为 ≤500ms 的小睡：客户端断开只能在下一次写出时被发现，
          // 整段睡满会把手里的并发租约多攥最多一个 chunkDelay（DEF-09），切片后断连检测 ≤500ms。
          long remaining = delay;
          while (remaining > 0) {
            long slice = Math.min(remaining, 500);
            try {
              Thread.sleep(slice);
            } catch (InterruptedException e) {
              Thread.currentThread().interrupt();
              return;
            }
            remaining -= slice;
          }
        }
      }
      output.write("data: [DONE]\n\n".getBytes(StandardCharsets.UTF_8));
      output.flush();
    };
    String configured = configuredContentType(headers);
    java.util.Map<String, String> effectiveHeaders = new java.util.LinkedHashMap<>();
    headers.forEach((key, value) -> {
      if (!"content-type".equalsIgnoreCase(key)) {
        effectiveHeaders.put(key, value);
      }
    });
    return ResponseEntity.status(status)
        .contentType(configured == null ? MediaType.TEXT_EVENT_STREAM : MediaType.parseMediaType(configured))
        .header("Cache-Control", "no-cache")
        .header("Connection", "keep-alive")
        .headers(http -> effectiveHeaders.forEach(http::add))
        .body(stream);
  }

  /**
   * 流式响应写回 servlet 输出流。控制器声明 ResponseEntity<?> 时泛型擦除，Spring 的
   * StreamingResponseBody 返回值处理器不生效（报 No converter ... text/event-stream），
   * 所以流式结果必须由调用方在此直接写回；写回成功返回 true，非流式结果返回 false 交回正常返回链路。
   */
  public static boolean writeStreamingTo(ResponseEntity<?> result, HttpServletResponse response) throws IOException {
    if (!(result.getBody() instanceof StreamingResponseBody streamBody)) {
      return false;
    }
    response.setStatus(result.getStatusCode().value());
    result.getHeaders().forEach((key, values) -> values.forEach(value -> response.addHeader(key, value)));
    streamBody.writeTo(response.getOutputStream());
    response.flushBuffer();
    return true;
  }
}

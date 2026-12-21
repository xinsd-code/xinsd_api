package com.xinsd.apiforge.module.mock;

import com.xinsd.apiforge.common.SuccessResponse;
import com.xinsd.apiforge.module.group.GroupService;
import com.xinsd.apiforge.module.mock.dto.MockRequest;
import com.xinsd.apiforge.module.mock.dto.MockResponse;
import com.xinsd.apiforge.module.mock.dto.MockSummary;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
public class MockController {
  private final MockService mockService;
  private final MockRuntime mockRuntime;
  private final GroupService groupService;

  public MockController(MockService mockService, MockRuntime mockRuntime, GroupService groupService) {
    this.mockService = mockService;
    this.mockRuntime = mockRuntime;
    this.groupService = groupService;
  }

  @RequestMapping(path = "/api/mocks", method = RequestMethod.GET)
  public List<MockSummary> list() {
    return mockService.listSummary();
  }

  @RequestMapping(path = "/api/mocks", method = RequestMethod.POST)
  public ResponseEntity<MockResponse> create(@RequestBody MockRequest body) {
    MockResponse created = mockService.create(body);
    if ("toggle".equals(body.action())) {
      return ResponseEntity.ok(created);
    }
    return ResponseEntity.status(201).body(created);
  }

  @RequestMapping(path = "/api/mocks/import-openapi", method = RequestMethod.POST)
  public Map<String, Object> importOpenApi(@RequestBody Map<String, Object> body) {
    return mockService.importOpenApi(
        body.get("content") == null ? null : String.valueOf(body.get("content")),
        body.get("apiGroup") == null ? null : String.valueOf(body.get("apiGroup"))
    );
  }

  @RequestMapping(path = "/api/mocks/{id}", method = RequestMethod.GET)
  public MockResponse get(@PathVariable String id) {
    return mockService.get(id);
  }

  @RequestMapping(path = "/api/mocks/{id}", method = {RequestMethod.PUT, RequestMethod.PATCH})
  public MockResponse update(@PathVariable String id, @RequestBody MockRequest body) {
    return mockService.update(id, body);
  }

  @RequestMapping(path = "/api/mocks/{id}", method = RequestMethod.DELETE)
  public SuccessResponse delete(@PathVariable String id) {
    mockService.delete(id);
    return SuccessResponse.ok();
  }

  @RequestMapping(path = "/mock/**")
  public ResponseEntity<?> runtime(HttpServletRequest request, jakarta.servlet.http.HttpServletResponse response) throws Exception {
    com.xinsd.apiforge.integration.RuntimeRequest runtimeRequest = com.xinsd.apiforge.integration.RuntimeRequest.from(request, "/mock");
    String requestPath = runtimeRequest.path();
    Map<String, String> headers = runtimeRequest.headers();
    Map<String, String> params = new java.util.LinkedHashMap<>(runtimeRequest.query());
    Object body = runtimeRequest.body();
    if (body instanceof Map<?, ?> map) {
      // 对象/数组入参序列化为 JSON（而非 Java toString），保证参数匹配与 {{field}} 模板拿到可解析的值
      map.forEach((key, value) -> params.put(String.valueOf(key), value == null
          ? ""
          : (value instanceof String text ? text : value instanceof Number || value instanceof Boolean ? String.valueOf(value) : com.xinsd.apiforge.common.Jsons.write(value))));
    }
    MockRuntime.Match match = MockRuntime.find(mockService.listEnabled(), runtimeRequest.method(), requestPath, headers, params, body);
    String expected = request.getHeader("X-Api-Forge-Expected-Mock");
    if (match == null || (expected != null && !expected.equals(match.mock().getId()))) {
      Map<String, Object> error = new LinkedHashMap<>();
      error.put("error", "No matching mock found");
      error.put("path", requestPath);
      error.put("method", runtimeRequest.method());
      error.put("hint", "Create a mock API configuration matching this path and method");
      return ResponseEntity.status(404).body(error);
    }
    MockRecord mock = match.mock();
    List<Map<String, Object>> groupVars = new ArrayList<>();
    for (Object item : groupService.getVariables(mock.getApiGroup() == null ? "未分组" : mock.getApiGroup())) {
      if (item instanceof Map<?, ?> map) {
        groupVars.add(com.xinsd.apiforge.common.Jsons.map(map));
      }
    }
    ResponseEntity<?> result = mockRuntime.respond(mock, match.pathParams(), groupVars, match.scenario());
    // 流式响应由 servlet 输出流直接写回（声明 ResponseEntity<?> 时 Spring 流式返回值处理器不生效）
    if (MockRuntime.writeStreamingTo(result, response)) {
      return null;
    }
    return result;
  }
}

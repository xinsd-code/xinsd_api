package com.xinsd.apiforge.module.scheduledtask;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.JsonColumns;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.integration.OutboundHttpClient;
import com.xinsd.apiforge.integration.VariableResolver;
import com.xinsd.apiforge.module.group.GroupService;
import com.xinsd.apiforge.module.apiclient.ApiClientRecord;
import com.xinsd.apiforge.module.apiclient.ApiClientService;
import com.xinsd.apiforge.module.dbapi.DbApiService;
import com.xinsd.apiforge.module.forward.ForwardService;
import com.xinsd.apiforge.module.mock.MockRecord;
import com.xinsd.apiforge.module.mock.MockService;
import org.springframework.stereotype.Component;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Component
public class ScheduledTaskApiCaller {
  private final DbApiService dbApiService;
  private final ForwardService forwardService;
  private final ApiClientService apiClientService;
  private final MockService mockService;
  private final OutboundHttpClient httpClient;
  private final GroupService groupService;

  public ScheduledTaskApiCaller(
      DbApiService dbApiService,
      ForwardService forwardService,
      ApiClientService apiClientService,
      MockService mockService,
      OutboundHttpClient httpClient,
      GroupService groupService
  ) {
    this.dbApiService = dbApiService;
    this.forwardService = forwardService;
    this.apiClientService = apiClientService;
    this.mockService = mockService;
    this.httpClient = httpClient;
    this.groupService = groupService;
  }

  public void requireApi(String apiType, String apiId) {
    switch (apiType) {
      case "db-api" -> dbApiService.require(apiId);
      case "forward" -> forwardService.require(apiId);
      case "api-client" -> {
        if (apiClientService.getRecord(apiId) == null) {
          throw ApiException.notFound("API 接入不存在");
        }
      }
      case "mock" -> {
        if (mockService.getRecord(apiId) == null) {
          throw ApiException.notFound("Mock 接口不存在");
        }
      }
      default -> throw ApiException.badRequest("不支持的接口类型");
    }
  }

  /** 固定版本时的保存期校验：版本不存在直接报错；mock 无版本概念 */
  public void requireApiVersion(String apiType, String apiId, Integer version) {
    if (version == null) {
      return;
    }
    switch (apiType) {
      case "db-api" -> dbApiService.resolveConfig(apiId, version);
      case "forward" -> forwardService.requireVersion(apiId, version);
      case "api-client" -> apiClientService.resolveRecord(apiId, version);
      default -> throw ApiException.badRequest("Mock 接口不支持固定版本");
    }
  }

  /** version=null 跟随最新已发布版本（无版本时按实时配置），固定版本则按该版本快照执行 */
  public Object invoke(String apiType, String apiId, Integer version, Map<String, Object> runParams) {
    Map<String, Object> params = runParams == null ? Map.of() : runParams;
    return switch (apiType) {
      case "db-api" -> invokeDbApi(apiId, version, params);
      case "forward" -> invokeForward(apiId, version, params);
      case "api-client" -> invokeApiClient(apiId, version, params);
      case "mock" -> {
        if (version != null) {
          throw ApiException.badRequest("Mock 接口不支持固定版本");
        }
        yield invokeMock(apiId, params);
      }
      default -> throw ApiException.badRequest("不支持的接口类型");
    };
  }

  private Object invokeDbApi(String apiId, Integer version, Map<String, Object> params) {
    Map<String, Object> execution = dbApiService.executeConfig(dbApiService.resolveConfig(apiId, version), params, null);
    return execution.get("result");
  }

  private Object invokeForward(String apiId, Integer version, Map<String, Object> params) {
    Map<String, Object> payload = forwardService.executeResolved(forwardService.require(apiId), version, params);
    int status = Values.integer(payload.get("status"), 500);
    if (status >= 400) {
      throw ApiException.badRequest("接口返回 " + status);
    }
    return normalizeBody(payload.get("data"));
  }

  private Object invokeApiClient(String apiId, Integer version, Map<String, Object> params) {
    ApiClientRecord client = apiClientService.resolveRecord(apiId, version);
    List<Map<String, Object>> groupVars = groupVars(client.getApiGroup());
    String method = Values.upper(client.getMethod(), "GET");
    String url = withQuery(resolveText(client.getUrl(), groupVars, params), JsonColumns.list(client.getRequestParams()), groupVars, params);
    Map<String, String> headers = new LinkedHashMap<>();
    for (Object item : JsonColumns.list(client.getRequestHeaders())) {
      Map<String, Object> pair = Jsons.map(item);
      String key = Values.trim(pair.get("key"), "");
      if (key.isBlank()) {
        continue;
      }
      headers.put(resolveText(key, groupVars, params), resolveText(Values.str(pair.get("value"), ""), groupVars, params));
    }
    String body = resolveText(client.getRequestBody(), groupVars, params);
    if ((body == null || body.isBlank()) && !params.isEmpty() && !"GET".equals(method) && !"HEAD".equals(method)) {
      body = Jsons.write(params);
    }
    if (body != null && !body.isBlank() && headers.keySet().stream().noneMatch(key -> key.equalsIgnoreCase("content-type"))) {
      headers.put("Content-Type", "application/json");
    }
    var response = httpClient.send(method, url, headers, body == null || body.isBlank() ? null : body);
    String text = response.body() == null ? "" : new String(response.body(), StandardCharsets.UTF_8);
    if (response.statusCode() >= 400) {
      throw ApiException.badRequest("接口返回 " + response.statusCode() + "：" + truncate(text));
    }
    return normalizeBody(text);
  }

  private Object invokeMock(String apiId, Map<String, Object> params) {
    MockRecord mock = mockService.getRecord(apiId);
    if (mock == null) {
      throw ApiException.notFound("Mock 接口不存在");
    }
    if (mock.getEnabled() == null || mock.getEnabled() == 0) {
      throw ApiException.badRequest("Mock 接口未启用");
    }
    // 同步/调试链路与 /mock 运行时同口径尊重 responseDelay（上限 10s），此前被绕过（DEF-11）
    if (mock.getResponseDelay() != null && mock.getResponseDelay() > 0) {
      try {
        Thread.sleep(Math.min(mock.getResponseDelay(), 10_000));
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        throw new ApiException(503, "同步调用被中断");
      }
    }
    String body = apply(mock.getResponseBody() == null ? "" : mock.getResponseBody(), params);
    if (body.isBlank()) {
      throw ApiException.badRequest("Mock 接口没有响应内容");
    }
    return normalizeBody(body);
  }

  private String withQuery(String url, List<Object> requestParams, List<Map<String, Object>> groupVars, Map<String, Object> runParams) {
    StringBuilder builder = new StringBuilder(url == null ? "" : url);
    boolean first = builder.indexOf("?") < 0;
    for (Object item : requestParams) {
      Map<String, Object> pair = Jsons.map(item);
      String key = Values.trim(pair.get("key"), "");
      if (key.isBlank()) {
        continue;
      }
      builder.append(first ? '?' : '&');
      first = false;
      builder.append(URLEncoder.encode(resolveText(key, groupVars, runParams), StandardCharsets.UTF_8));
      builder.append('=');
      builder.append(URLEncoder.encode(resolveText(Values.str(pair.get("value"), ""), groupVars, runParams), StandardCharsets.UTF_8));
    }
    return builder.toString();
  }

  private List<Map<String, Object>> groupVars(String groupName) {
    List<Map<String, Object>> vars = new ArrayList<>();
    String name = groupName == null || groupName.isBlank() ? "未分组" : groupName;
    for (Object item : groupService.getVariables(name)) {
      if (item instanceof Map<?, ?> map) {
        vars.add(Jsons.map(map));
      }
    }
    return vars;
  }

  /** 先替换分组变量（#token / {{token}}），再用本次运行参数覆盖 {{key}}。 */
  private String resolveText(String text, List<Map<String, Object>> groupVars, Map<String, Object> params) {
    return apply(VariableResolver.resolve(text, groupVars), params);
  }

  private Object normalizeBody(Object body) {
    if (body instanceof String text) {
      if (text.isBlank()) {
        return null;
      }
      return Jsons.parse(text);
    }
    return body;
  }

  private String apply(String text, Map<String, Object> params) {
    if (text == null || params == null) {
      return text;
    }
    String resolved = text;
    for (Map.Entry<String, Object> entry : params.entrySet()) {
      if (entry.getKey() == null || entry.getKey().isBlank() || entry.getValue() == null) {
        continue;
      }
      resolved = resolved.replace("{{" + entry.getKey() + "}}", stringify(entry.getValue()));
    }
    return resolved;
  }

  private String stringify(Object value) {
    if (value instanceof String || value instanceof Number || value instanceof Boolean) {
      return String.valueOf(value);
    }
    return Jsons.write(value);
  }

  private String truncate(String text) {
    String compact = text == null ? "" : text.replaceAll("\\s+", " ").trim();
    return compact.length() > 180 ? compact.substring(0, 180) : compact;
  }
}

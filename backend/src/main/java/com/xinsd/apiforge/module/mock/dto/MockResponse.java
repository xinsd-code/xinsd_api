package com.xinsd.apiforge.module.mock.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonValue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public record MockResponse(
    String id,
    String name,
    String path,
    String method,
    String description,
    boolean enabled,
    List<Object> requestHeaders,
    List<Object> requestParams,
    String requestBody,
    Integer responseStatus,
    List<Object> responseHeaders,
    String responseBody,
    Integer responseDelay,
    @JsonProperty("isStream") boolean stream,
    Map<String, Object> streamConfig,
    List<Object> scenarios,
    String apiGroup,
    String createdAt,
    String updatedAt
  ) {
  @JsonValue
  public Map<String, Object> toJson() {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", id);
    map.put("name", name);
    map.put("path", path);
    map.put("method", method);
    map.put("description", description);
    map.put("enabled", enabled);
    map.put("requestHeaders", requestHeaders);
    map.put("requestParams", requestParams);
    map.put("requestBody", requestBody);
    map.put("responseStatus", responseStatus);
    map.put("responseHeaders", responseHeaders);
    map.put("responseBody", responseBody);
    map.put("responseDelay", responseDelay);
    map.put("isStream", stream);
    map.put("streamConfig", streamConfig);
    map.put("scenarios", scenarios);
    map.put("apiGroup", apiGroup);
    map.put("createdAt", createdAt);
    map.put("updatedAt", updatedAt);
    return map;
  }
}

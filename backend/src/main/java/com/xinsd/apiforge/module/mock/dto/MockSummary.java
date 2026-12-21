package com.xinsd.apiforge.module.mock.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonValue;

import java.util.LinkedHashMap;
import java.util.Map;

public record MockSummary(
    String id,
    String name,
    String path,
    String method,
    String description,
    boolean enabled,
    @JsonProperty("isStream") boolean stream,
    Integer responseDelay,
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
    map.put("isStream", stream);
    map.put("responseDelay", responseDelay);
    map.put("apiGroup", apiGroup);
    map.put("createdAt", createdAt);
    map.put("updatedAt", updatedAt);
    return map;
  }
}

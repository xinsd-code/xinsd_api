package com.xinsd.apiforge.module.forward.dto;

import java.util.List;
import java.util.Map;

public record ForwardResponse(
    String id,
    String name,
    String apiGroup,
    String description,
    String method,
    String path,
    List<Object> customParams,
    String targetType,
    String targetId,
    Integer targetVersion,
    List<Object> paramBindings,
    Map<String, Object> orchestration,
    Map<String, Object> redisConfig,
    Integer currentOrchestrationVersion,
    String createdAt,
    String updatedAt
) {
  @SuppressWarnings("unchecked")
  public static ForwardResponse from(Map<String, Object> map) {
    return new ForwardResponse(
        str(map.get("id")), str(map.get("name")), str(map.get("apiGroup")), str(map.get("description")),
        str(map.get("method")), str(map.get("path")), (List<Object>) map.get("customParams"),
        str(map.get("targetType")), str(map.get("targetId")), integer(map.get("targetVersion")),
        (List<Object>) map.get("paramBindings"),
        (Map<String, Object>) map.get("orchestration"), (Map<String, Object>) map.get("redisConfig"),
        integer(map.get("currentOrchestrationVersion")),
        str(map.get("createdAt")), str(map.get("updatedAt"))
    );
  }

  private static String str(Object value) {
    return value == null ? null : String.valueOf(value);
  }

  private static Integer integer(Object value) {
    if (value instanceof Number number) {
      return number.intValue();
    }
    if (value != null) {
      try {
        return Integer.parseInt(String.valueOf(value));
      } catch (NumberFormatException ignored) {
        return null;
      }
    }
    return null;
  }
}

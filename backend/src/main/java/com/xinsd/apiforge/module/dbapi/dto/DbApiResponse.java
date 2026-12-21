package com.xinsd.apiforge.module.dbapi.dto;

import java.util.List;
import java.util.Map;

public record DbApiResponse(
    String id,
    String name,
    String apiGroup,
    String description,
    String method,
    String path,
    List<Object> customParams,
    String databaseInstanceId,
    String sqlTemplate,
    List<Object> paramBindings,
    String createdAt,
    String updatedAt
) {
  @SuppressWarnings("unchecked")
  public static DbApiResponse from(Map<String, Object> map) {
    return new DbApiResponse(
        text(map.get("id")), text(map.get("name")), text(map.get("apiGroup")), text(map.get("description")),
        text(map.get("method")), text(map.get("path")), (List<Object>) map.get("customParams"),
        text(map.get("databaseInstanceId")), text(map.get("sqlTemplate")), (List<Object>) map.get("paramBindings"),
        text(map.get("createdAt")), text(map.get("updatedAt"))
    );
  }

  private static String text(Object value) {
    return value == null ? null : String.valueOf(value);
  }
}

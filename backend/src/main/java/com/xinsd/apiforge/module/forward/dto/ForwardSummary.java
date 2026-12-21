package com.xinsd.apiforge.module.forward.dto;

import java.util.Map;

public record ForwardSummary(
    String id,
    String name,
    String method,
    String path,
    String apiGroup,
    String description,
    String createdAt,
    String updatedAt
) {
  public static ForwardSummary from(Map<String, Object> map) {
    return new ForwardSummary(
        text(map.get("id")), text(map.get("name")), text(map.get("method")), text(map.get("path")),
        text(map.get("apiGroup")), text(map.get("description")), text(map.get("createdAt")), text(map.get("updatedAt"))
    );
  }

  private static String text(Object value) {
    return value == null ? null : String.valueOf(value);
  }
}

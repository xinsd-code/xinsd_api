package com.xinsd.apiforge.module.nl2data.dto;

import java.util.List;
import java.util.Map;

public record Nl2DataHistoryResponse(
    String id,
    String timestamp,
    String question,
    String title,
    String trigger,
    String sql,
    String summary,
    String datasource,
    String engine,
    List<Object> columns,
    List<Object> rows,
    String prompt,
    Boolean isReference,
    String createdAt,
    String updatedAt
) {
  @SuppressWarnings("unchecked")
  public static Nl2DataHistoryResponse from(Map<String, Object> map) {
    return new Nl2DataHistoryResponse(
        text(map.get("id")), text(map.get("timestamp")), text(map.get("question")), text(map.get("title")),
        text(map.get("trigger")), text(map.get("sql")), text(map.get("summary")), text(map.get("datasource")),
        text(map.get("engine")), (List<Object>) map.get("columns"), (List<Object>) map.get("rows"), text(map.get("prompt")),
        map.get("isReference") instanceof Boolean flag ? flag : Boolean.FALSE,
        text(map.get("createdAt")), text(map.get("updatedAt"))
    );
  }

  private static String text(Object value) {
    return value == null ? null : String.valueOf(value);
  }
}

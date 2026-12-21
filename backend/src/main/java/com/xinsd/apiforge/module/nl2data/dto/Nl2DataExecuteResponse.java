package com.xinsd.apiforge.module.nl2data.dto;

import java.util.List;
import java.util.Map;

public record Nl2DataExecuteResponse(
    String sql,
    List<Object> columns,
    List<Object> rows,
    String summary,
    String datasource,
    String engine,
    String previewSql
) {
  @SuppressWarnings("unchecked")
  public static Nl2DataExecuteResponse from(Map<String, Object> map) {
    return new Nl2DataExecuteResponse(
        text(map.get("sql")), (List<Object>) map.get("columns"), (List<Object>) map.get("rows"),
        text(map.get("summary")), text(map.get("datasource")), text(map.get("engine")), text(map.get("previewSql"))
    );
  }

  private static String text(Object value) {
    return value == null ? null : String.valueOf(value);
  }
}

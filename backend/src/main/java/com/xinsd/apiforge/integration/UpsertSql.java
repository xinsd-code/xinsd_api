package com.xinsd.apiforge.integration;

import java.util.List;

public final class UpsertSql {
  private UpsertSql() {}

  public static String quote(String engine, String identifier) {
    if (identifier == null || identifier.isBlank()) {
      throw new IllegalArgumentException("表名或列名不能为空");
    }
    String[] parts = identifier.split("\\.", -1);
    if (parts.length == 0 || parts.length > 2) {
      throw new IllegalArgumentException("表名格式不合法");
    }
    String quote = "mysql".equals(engine) ? "`" : "\"";
    StringBuilder builder = new StringBuilder();
    for (int i = 0; i < parts.length; i++) {
      if (!parts[i].matches("[A-Za-z0-9_]+")) {
        throw new IllegalArgumentException("表名或列名格式不合法");
      }
      if (i > 0) {
        builder.append('.');
      }
      builder.append(quote).append(parts[i]).append(quote);
    }
    return builder.toString();
  }

  public static String exists(String engine, String table, List<String> matchColumns, List<Boolean> matchNulls) {
    return "SELECT 1 FROM " + quote(engine, table) + " WHERE " + where(engine, matchColumns, matchNulls) + " LIMIT 1";
  }

  public static String update(String engine, String table, List<String> columns, List<String> matchColumns, List<Boolean> matchNulls) {
    StringBuilder builder = new StringBuilder("UPDATE ").append(quote(engine, table)).append(" SET ");
    for (int i = 0; i < columns.size(); i++) {
      if (i > 0) {
        builder.append(", ");
      }
      builder.append(quote(engine, columns.get(i))).append(" = ?");
    }
    builder.append(" WHERE ").append(where(engine, matchColumns, matchNulls));
    return builder.toString();
  }

  public static String insert(String engine, String table, List<String> columns) {
    StringBuilder builder = new StringBuilder("INSERT INTO ").append(quote(engine, table)).append(" (");
    StringBuilder values = new StringBuilder();
    for (int i = 0; i < columns.size(); i++) {
      if (i > 0) {
        builder.append(", ");
        values.append(", ");
      }
      builder.append(quote(engine, columns.get(i)));
      values.append('?');
    }
    builder.append(") VALUES (").append(values).append(')');
    return builder.toString();
  }

  private static String where(String engine, List<String> columns, List<Boolean> nulls) {
    if (columns.size() != nulls.size()) {
      throw new IllegalArgumentException("匹配列和空值标记数量不一致");
    }
    StringBuilder builder = new StringBuilder();
    for (int i = 0; i < columns.size(); i++) {
      if (i > 0) {
        builder.append(" AND ");
      }
      builder.append(quote(engine, columns.get(i)));
      builder.append(Boolean.TRUE.equals(nulls.get(i)) ? " IS NULL" : " = ?");
    }
    return builder.toString();
  }
}

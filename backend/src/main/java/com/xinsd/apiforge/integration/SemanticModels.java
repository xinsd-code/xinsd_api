package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

public final class SemanticModels {
  private static final List<String> ROLES = List.of("metric", "dimension", "time", "identifier", "attribute");

  private SemanticModels() {}

  public static Map<String, Object> sanitizeMappings(Object input) {
    Map<String, Object> result = new LinkedHashMap<>();
    if (!(input instanceof Map<?, ?> map)) {
      return result;
    }
    map.forEach((table, value) -> {
      if (value instanceof Map<?, ?> tableMap) {
        Map<String, Object> fields = new LinkedHashMap<>();
        Object rawFields = tableMap.containsKey("fields") ? tableMap.get("fields") : tableMap;
        if (rawFields instanceof Map<?, ?> fieldMap) {
          fieldMap.forEach((column, mapping) -> {
            if ("description".equals(String.valueOf(column)) || "fields".equals(String.valueOf(column))) {
              return;
            }
            Map<String, Object> sanitized = sanitizeMapping(mapping);
            if (!sanitized.isEmpty()) {
              fields.put(String.valueOf(column), sanitized);
            }
          });
        }
        Map<String, Object> tableResult = new LinkedHashMap<>();
        String description = Values.trim(tableMap.get("description"), "");
        if (!description.isBlank()) {
          tableResult.put("description", description);
        }
        if (!fields.isEmpty()) {
          tableResult.put("fields", fields);
        }
        if (!tableResult.isEmpty()) {
          result.put(String.valueOf(table), tableResult);
        }
      }
    });
    return result;
  }

  public static Map<String, Object> sanitizeSemanticModel(Object input) {
    if (!(input instanceof Map<?, ?> map)) {
      return null;
    }
    Map<String, Object> source = Jsons.map(map);
    List<Map<String, Object>> entities = new ArrayList<>();
    for (Object item : Values.list(source.get("entities"))) {
      Map<String, Object> entity = sanitizeEntity(item);
      if (entity != null) {
        entities.add(entity);
      }
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("source", "manual".equals(source.get("source")) ? "manual" : "generated");
    result.put("updatedAt", Values.str(source.get("updatedAt"), ""));
    result.put("entities", entities);
    result.put("entityCount", entities.size());
    return result;
  }

  public static Map<String, Object> effectiveMappings(Object metricMappings, Object semanticModel) {
    Map<String, Object> fromSemantic = mappingsFromSemantic(semanticModel);
    if (!fromSemantic.isEmpty()) {
      return fromSemantic;
    }
    return sanitizeMappings(metricMappings);
  }

  public static Map<String, Object> deriveSnapshot(Map<String, Object> schema, Map<String, Object> metricMappings) {
    List<Map<String, Object>> entities = new ArrayList<>();
    for (Object item : Values.list(schema.get("collections"))) {
      Map<String, Object> collection = Jsons.map(item);
      if (!"table".equals(collection.get("category"))) {
        continue;
      }
      entities.add(buildEntity(collection, metricMappings));
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("entities", entities);
    result.put("entityCount", entities.size());
    result.put("source", "generated");
    result.put("updatedAt", java.time.Instant.now().toString());
    return result;
  }

  public static Map<String, Object> buildEntity(Map<String, Object> collection, Map<String, Object> metricMappings) {
    String table = String.valueOf(collection.get("name"));
    Map<String, Object> tableMetrics = Jsons.map(metricMappings.getOrDefault(table, Map.of()));
    Map<String, Object> fieldsMap = Jsons.map(tableMetrics.getOrDefault("fields", Map.of()));
    List<Map<String, Object>> fields = new ArrayList<>();
    for (Object columnObj : Values.list(collection.get("columns"))) {
      Map<String, Object> column = Jsons.map(columnObj);
      String columnName = String.valueOf(column.get("name"));
      Map<String, Object> metric = Jsons.map(fieldsMap.getOrDefault(columnName, Map.of()));
      Map<String, Object> field = new LinkedHashMap<>();
      field.put("table", table);
      field.put("column", columnName);
      field.put("metricName", Values.trim(metric.get("metricName"), Values.trim(column.get("comment"), columnName)));
      field.put("description", Values.trim(metric.get("description"), Values.trim(column.get("comment"), "")));
      field.put("metricType", Values.trim(metric.get("metricType"), ""));
      field.put("calcMode", Values.trim(metric.get("calcMode"), ""));
      field.put("enableForNer", Boolean.TRUE.equals(metric.get("enableForNer")));
      field.put("aliases", Values.list(metric.get("aliases")));
      field.put("semanticRole", inferRole(column));
      field.put("derivedFrom", metric.isEmpty() ? "schema" : "mapping");
      fields.add(field);
    }
    Map<String, Object> entity = new LinkedHashMap<>();
    entity.put("table", table);
    entity.put("description", Values.trim(tableMetrics.get("description"), Values.trim(collection.get("detail"), "")));
    entity.put("metrics", namesByRole(fields, "metric"));
    entity.put("dimensions", namesByRole(fields, "dimension"));
    entity.put("timeFields", namesByRole(fields, "time"));
    entity.put("identifierFields", namesByRole(fields, "identifier"));
    entity.put("nerEnabledFields", fields.stream().filter(field -> Boolean.TRUE.equals(field.get("enableForNer"))).map(field -> String.valueOf(field.get("metricName"))).toList());
    entity.put("fields", fields);
    return entity;
  }

  public static String inferRole(Map<String, Object> column) {
    String name = String.valueOf(column.getOrDefault("name", "")).toLowerCase();
    String type = String.valueOf(column.getOrDefault("type", ""));
    if (Pattern.compile("date|time|timestamp|datetime", Pattern.CASE_INSENSITIVE).matcher(type).find()
        || Pattern.compile("date|time|day|dt|created|updated", Pattern.CASE_INSENSITIVE).matcher(name).find()) {
      return "time";
    }
    if (Boolean.TRUE.equals(column.get("isPrimary")) || Pattern.compile("(^id$|_id$|uuid|code$)", Pattern.CASE_INSENSITIVE).matcher(name).find()) {
      return "identifier";
    }
    if (Pattern.compile("int|decimal|numeric|float|double|real|serial|number|bigint|smallint", Pattern.CASE_INSENSITIVE).matcher(type).find()) {
      return "metric";
    }
    if (Pattern.compile("char|text|json|uuid|enum|set", Pattern.CASE_INSENSITIVE).matcher(type).find()) {
      return "dimension";
    }
    return "attribute";
  }

  private static List<String> namesByRole(List<Map<String, Object>> fields, String role) {
    return fields.stream().filter(field -> role.equals(field.get("semanticRole"))).map(field -> String.valueOf(field.get("metricName"))).limit(12).toList();
  }

  private static Map<String, Object> sanitizeMapping(Object mapping) {
    if (!(mapping instanceof Map<?, ?> map)) {
      return Map.of();
    }
    Map<String, Object> result = new LinkedHashMap<>();
    String metricName = Values.trim(map.get("metricName"), "");
    String description = Values.trim(map.get("description"), "");
    String metricType = Values.trim(map.get("metricType"), "");
    String calcMode = Values.trim(map.get("calcMode"), "");
    boolean enableForNer = Boolean.TRUE.equals(map.get("enableForNer"));
    List<Object> aliases = Values.list(map.get("aliases")).stream().map(item -> Values.trim(item, "")).filter(item -> !item.isBlank()).distinct().map(item -> (Object) item).toList();
    if (!metricName.isBlank()) result.put("metricName", metricName);
    if (!description.isBlank()) result.put("description", description);
    if (!metricType.isBlank()) result.put("metricType", metricType);
    if (!calcMode.isBlank()) result.put("calcMode", calcMode);
    if (enableForNer) result.put("enableForNer", true);
    if (!aliases.isEmpty()) result.put("aliases", aliases);
    return result;
  }

  private static Map<String, Object> sanitizeEntity(Object input) {
    if (!(input instanceof Map<?, ?> map)) {
      return null;
    }
    String table = Values.trim(map.get("table"), "");
    if (table.isBlank()) {
      return null;
    }
    List<Map<String, Object>> fields = new ArrayList<>();
    for (Object item : Values.list(map.get("fields"))) {
      Map<String, Object> field = sanitizeField(item);
      if (field != null) {
        fields.add(field);
      }
    }
    Map<String, Object> entity = new LinkedHashMap<>();
    entity.put("table", table);
    entity.put("description", Values.trim(map.get("description"), ""));
    entity.put("metrics", Values.list(map.get("metrics")));
    entity.put("dimensions", Values.list(map.get("dimensions")));
    entity.put("timeFields", Values.list(map.get("timeFields")));
    entity.put("identifierFields", Values.list(map.get("identifierFields")));
    entity.put("nerEnabledFields", Values.list(map.get("nerEnabledFields")));
    entity.put("fields", fields);
    return entity;
  }

  private static Map<String, Object> sanitizeField(Object input) {
    if (!(input instanceof Map<?, ?> map)) {
      return null;
    }
    String table = Values.trim(map.get("table"), "");
    String column = Values.trim(map.get("column"), "");
    String metricName = Values.trim(map.get("metricName"), "");
    if (table.isBlank() || column.isBlank() || metricName.isBlank()) {
      return null;
    }
    Map<String, Object> field = new LinkedHashMap<>();
    field.put("table", table);
    field.put("column", column);
    field.put("metricName", metricName);
    field.put("description", Values.trim(map.get("description"), ""));
    field.put("metricType", Values.trim(map.get("metricType"), ""));
    field.put("calcMode", Values.trim(map.get("calcMode"), ""));
    field.put("enableForNer", Boolean.TRUE.equals(map.get("enableForNer")));
    field.put("aliases", Values.list(map.get("aliases")));
    String role = Values.trim(map.get("semanticRole"), "attribute");
    field.put("semanticRole", ROLES.contains(role) ? role : "attribute");
    String derived = Values.trim(map.get("derivedFrom"), "schema");
    field.put("derivedFrom", List.of("mapping", "manual", "schema").contains(derived) ? derived : "schema");
    return field;
  }

  public static Map<String, Object> mappingsFromSemantic(Object semanticModel) {
    Map<String, Object> sanitized = sanitizeSemanticModel(semanticModel);
    if (sanitized == null) {
      return Map.of();
    }
    Map<String, Object> result = new LinkedHashMap<>();
    for (Object item : Values.list(sanitized.get("entities"))) {
      Map<String, Object> entity = Jsons.map(item);
      Map<String, Object> fields = new LinkedHashMap<>();
      for (Object fieldObj : Values.list(entity.get("fields"))) {
        Map<String, Object> field = Jsons.map(fieldObj);
        Map<String, Object> mapping = new LinkedHashMap<>();
        mapping.put("metricName", field.get("metricName"));
        mapping.put("description", field.get("description"));
        mapping.put("metricType", field.get("metricType"));
        mapping.put("calcMode", field.get("calcMode"));
        mapping.put("enableForNer", field.get("enableForNer"));
        mapping.put("aliases", field.get("aliases"));
        fields.put(String.valueOf(field.get("column")), mapping);
      }
      Map<String, Object> table = new LinkedHashMap<>();
      table.put("description", entity.get("description"));
      table.put("fields", fields);
      result.put(String.valueOf(entity.get("table")), table);
    }
    return result;
  }
}

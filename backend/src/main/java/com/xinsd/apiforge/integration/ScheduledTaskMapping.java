package com.xinsd.apiforge.integration;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class ScheduledTaskMapping {
  private static final Pattern SOURCE = Pattern.compile("^(params|response)(\\.[A-Za-z0-9_]+)*$");
  private static final Pattern TOKEN = Pattern.compile("\\{\\{\\s*([^}]+?)\\s*\\}\\}");

  private ScheduledTaskMapping() {}

  public static boolean validSource(String source) {
    return source != null && SOURCE.matcher(source).matches();
  }

  public static List<Map<String, Object>> sampleFields(Object value, int limit) {
    List<Map<String, Object>> fields = new ArrayList<>();
    collectFields(value, "", fields, 0, Math.max(limit, 0));
    return fields;
  }

  public static List<Object> records(Object response, boolean expandDbApiRows) {
    return records(response, expandDbApiRows, null);
  }

  public static List<Object> records(Object response, boolean expandDbApiRows, String recordPath) {
    String path = recordPath == null ? "" : recordPath.trim();
    if (path.isEmpty()) {
      if (expandDbApiRows && response instanceof Map<?, ?> map && map.get("rows") instanceof List<?> rows) {
        return new ArrayList<>(rows);
      }
      if (response instanceof List<?> list) {
        return new ArrayList<>(list);
      }
      List<Object> single = new ArrayList<>();
      single.add(response);
      return single;
    }
    if ("$".equals(path)) {
      List<Object> single = new ArrayList<>();
      single.add(response);
      return single;
    }
    Object target = ".".equals(path) ? response : readPath(response, path);
    if (target instanceof List<?> list) {
      return new ArrayList<>(list);
    }
    if (target == null) {
      return List.of();
    }
    List<Object> single = new ArrayList<>();
    single.add(target);
    return single;
  }

  public static List<Map<String, Object>> listPaths(Object response) {
    List<Map<String, Object>> paths = new ArrayList<>();
    if (response instanceof List<?> list) {
      paths.add(listPath(".", list.size()));
      return paths;
    }
    collectListPaths(response, "", paths, 0);
    return paths;
  }

  public static String cacheKey(String template, Map<String, Object> params, Object sourceRow, Map<String, Object> mappedRow, int rowCount, int index, List<String> matchColumns) {
    String key = redisKey(template, params, sourceRow);
    if (rowCount <= 1 || keyUsesResponse(template)) {
      return key;
    }
    String suffix = "";
    if (matchColumns != null && mappedRow != null) {
      for (String column : matchColumns) {
        Object value = mappedRow.get(column);
        if (value != null && !String.valueOf(value).isBlank()) {
          suffix = String.valueOf(value);
          break;
        }
      }
    }
    if (suffix.isBlank()) {
      suffix = String.valueOf(index + 1);
    }
    return key + ":" + suffix;
  }

  public static Object resolve(String source, Map<String, Object> params, Object row) {
    if (!validSource(source)) {
      throw new IllegalArgumentException("映射来源需以 params 或 response 开头");
    }
    String text = source.trim();
    boolean fromParams = text.equals("params") || text.startsWith("params.");
    String path = text.equals("params") || text.equals("response") ? "" : text.substring(text.indexOf('.') + 1);
    Object base = fromParams ? params : row;
    if (path.isEmpty()) {
      return base;
    }
    return readPath(base, path);
  }

  public static Map<String, Object> mapRow(List<Map<String, Object>> mappings, Map<String, Object> params, Object row) {
    Map<String, Object> mapped = new LinkedHashMap<>();
    if (mappings == null) {
      return mapped;
    }
    for (Map<String, Object> mapping : mappings) {
      String column = String.valueOf(mapping.getOrDefault("column", "")).trim();
      String source = String.valueOf(mapping.getOrDefault("source", "")).trim();
      mapped.put(column, resolve(source, params, row));
    }
    return mapped;
  }

  public static boolean keyUsesResponse(String template) {
    if (template == null) {
      return false;
    }
    Matcher matcher = TOKEN.matcher(template);
    while (matcher.find()) {
      String path = matcher.group(1).trim();
      if ("response".equals(path) || path.startsWith("response.")) {
        return true;
      }
    }
    return false;
  }

  public static String redisKey(String template, Map<String, Object> params, Object row) {
    Map<String, Object> context = new LinkedHashMap<>();
    context.put("params", params == null ? Map.of() : params);
    context.put("response", row);
    String resolved = RedisKeys.resolveKeyRule(template, context).trim();
    if (resolved.isEmpty()) {
      throw new IllegalArgumentException("Redis Key 解析后为空");
    }
    return resolved;
  }

  private static Map<String, Object> listPath(String path, int count) {
    Map<String, Object> item = new LinkedHashMap<>();
    item.put("path", path);
    item.put("count", count);
    return item;
  }

  private static void collectListPaths(Object value, String path, List<Map<String, Object>> paths, int depth) {
    if (depth > 5 || !(value instanceof Map<?, ?> map)) {
      return;
    }
    for (Map.Entry<?, ?> entry : map.entrySet()) {
      String key = String.valueOf(entry.getKey());
      if (!key.matches("[A-Za-z0-9_]+")) {
        continue;
      }
      String next = path.isEmpty() ? key : path + "." + key;
      if (entry.getValue() instanceof List<?> list) {
        paths.add(listPath(next, list.size()));
        continue;
      }
      if (entry.getValue() instanceof Map<?, ?>) {
        collectListPaths(entry.getValue(), next, paths, depth + 1);
      }
    }
  }

  private static void collectFields(Object value, String path, List<Map<String, Object>> fields, int depth, int limit) {
    if (fields.size() >= limit || depth > 6) {
      return;
    }
    if (value instanceof Map<?, ?> map) {
      if (map.isEmpty()) {
        return;
      }
      for (Map.Entry<?, ?> entry : map.entrySet()) {
        if (fields.size() >= limit) {
          return;
        }
        String key = String.valueOf(entry.getKey());
        if (!key.matches("[A-Za-z0-9_]+")) {
          continue;
        }
        String next = path.isEmpty() ? key : path + "." + key;
        collectFields(entry.getValue(), next, fields, depth + 1, limit);
      }
      return;
    }
    if (value instanceof List<?> list) {
      if (list.isEmpty()) {
        return;
      }
      String next = path.isEmpty() ? "0" : path + ".0";
      collectFields(list.get(0), next, fields, depth + 1, limit);
      return;
    }
    addField(path, value, fields);
  }

  private static void addField(String path, Object value, List<Map<String, Object>> fields) {
    Map<String, Object> field = new LinkedHashMap<>();
    field.put("path", path);
    field.put("sample", sampleText(value));
    fields.add(field);
  }

  private static String sampleText(Object value) {
    if (value == null) {
      return "null";
    }
    String text = value instanceof String || value instanceof Number || value instanceof Boolean
        ? String.valueOf(value)
        : com.xinsd.apiforge.common.Jsons.write(value);
    String compact = text.replaceAll("\\s+", " ").trim();
    return compact.length() > 80 ? compact.substring(0, 80) + "…" : compact;
  }

  private static Object readPath(Object source, String path) {
    Object current = source;
    for (String segment : path.split("\\.")) {
      if (current instanceof String text && (text.startsWith("{") || text.startsWith("["))) {
        Object parsed = com.xinsd.apiforge.common.Jsons.parse(text);
        if (parsed != null && !(parsed instanceof String)) {
          current = parsed;
        }
      }
      if (current instanceof List<?> list) {
        try {
          current = list.get(Integer.parseInt(segment));
        } catch (Exception e) {
          return null;
        }
        continue;
      }
      if (!(current instanceof Map<?, ?> map)) {
        return null;
      }
      current = map.get(segment);
    }
    return current;
  }
}

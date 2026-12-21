package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.Jsons;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class JsonBodies {
  private JsonBodies() {}

  public record Field(String path, String type, String value) {}

  public static Object parseOrNull(String text) {
    if (text == null || text.isBlank()) {
      return Map.of();
    }
    try {
      return Jsons.MAPPER.readValue(text, Object.class);
    } catch (Exception e) {
      return null;
    }
  }

  public static List<Field> flatten(Object value) {
    return flatten(value, "");
  }

  private static List<Field> flatten(Object value, String basePath) {
    List<Field> fields = new ArrayList<>();
    if (value instanceof List<?> list) {
      if (list.isEmpty()) {
        if (!basePath.isEmpty()) {
          fields.add(new Field(basePath, "array", "[]"));
        }
        return fields;
      }
      for (int i = 0; i < list.size(); i++) {
        fields.addAll(flatten(list.get(i), basePath + "[" + i + "]"));
      }
      return fields;
    }
    if (value instanceof Map<?, ?> map) {
      if (map.isEmpty()) {
        if (!basePath.isEmpty()) {
          fields.add(new Field(basePath, "object", "{}"));
        }
        return fields;
      }
      map.forEach((key, item) -> fields.addAll(flatten(item, basePath.isEmpty()
          ? escapeKeySegment(String.valueOf(key))
          : basePath + "." + escapeKeySegment(String.valueOf(key)))));
      return fields;
    }
    if (basePath.isEmpty()) {
      return fields;
    }
    fields.add(new Field(basePath, detectType(value), stringify(value)));
    return fields;
  }

  public static Object build(List<Field> fields) {
    // 根结构跟随字段路径：数组根（flatten 产出的 "[n]" 路径）重建为 List，避免被改写成 {"0":..,"1":..}
    boolean arrayRoot = !fields.isEmpty() && fields.get(0).path().startsWith("[");
    Object root = arrayRoot ? new ArrayList<>() : new LinkedHashMap<String, Object>();
    for (Field field : fields) {
      root = setPath(root, tokenize(field.path()), coerce(field));
    }
    return root;
  }

  public static Map<String, Object> flattenToMap(Object body) {
    Map<String, Object> result = new LinkedHashMap<>();
    if (body instanceof Map<?, ?> map) {
      map.forEach((key, value) -> result.put(String.valueOf(key), value));
    }
    for (Field field : flatten(body)) {
      result.put(field.path(), field.value());
      result.put("$." + field.path(), field.value());
    }
    return result;
  }

  /** 键名含 . [ ] \ 时转义，避免 flatten 出的路径被 tokenize 误切分（{"a.b":1} 不再往返成 {"a":{"b":1}}）。 */
  private static String escapeKeySegment(String key) {
    return key.replaceAll("[\\\\.\\[\\]]", "\\\\$0");
  }

  /**
   * 转义感知的路径切分：\. \[ \] \\ 为字面量，其余 [n] 为数组下标；点号外的任意字符（含中文/空格）都是键名组成部分。
   * 旧正则 [A-Za-z0-9_$-]+ 会把中文键整体丢掉（build 塌缩为最后一个字段值）、空格键误拆成嵌套层级。
   */
  private static List<Object> tokenize(String path) {
    List<Object> tokens = new ArrayList<>();
    String normalized = path == null ? "" : path;
    StringBuilder name = new StringBuilder();
    boolean hasName = false;
    boolean escaped = false;
    for (int i = 0; i < normalized.length(); i++) {
      char c = normalized.charAt(i);
      if (escaped) {
        name.append(c);
        hasName = true;
        escaped = false;
        continue;
      }
      if (c == '\\') {
        escaped = true;
        hasName = true;
        continue;
      }
      if (c == '.') {
        if (hasName) {
          tokens.add(name.toString());
        }
        name.setLength(0);
        hasName = false;
        continue;
      }
      if (c == '[') {
        int close = normalized.indexOf(']', i);
        if (close > i && normalized.substring(i + 1, close).matches("\\d+")) {
          if (hasName) {
            tokens.add(name.toString());
            name.setLength(0);
            hasName = false;
          }
          tokens.add(Integer.parseInt(normalized.substring(i + 1, close)));
          i = close;
          continue;
        }
        name.append(c);
        hasName = true;
        continue;
      }
      if (c == ']') {
        continue;
      }
      name.append(c);
      hasName = true;
    }
    if (hasName) {
      tokens.add(name.toString());
    }
    return tokens;
  }

  @SuppressWarnings("unchecked")
  private static Object setPath(Object root, List<Object> tokens, Object value) {
    if (tokens.isEmpty()) {
      return value;
    }
    Object current = root;
    if (!(current instanceof Map) && !(current instanceof List) && tokens.get(0) instanceof String) {
      current = new LinkedHashMap<String, Object>();
    }
    Object cursor = current;
    for (int i = 0; i < tokens.size() - 1; i++) {
      Object token = tokens.get(i);
      Object nextToken = tokens.get(i + 1);
      if (token instanceof Integer index && cursor instanceof List<?> list) {
        List<Object> mutable = (List<Object>) list;
        while (mutable.size() <= index) {
          mutable.add(null);
        }
        Object child = mutable.get(index);
        if (child == null) {
          child = nextToken instanceof Integer ? new ArrayList<>() : new LinkedHashMap<String, Object>();
          mutable.set(index, child);
        }
        cursor = child;
      } else {
        Map<String, Object> map = cursor instanceof Map<?, ?> existing ? Jsons.map(existing) : new LinkedHashMap<>();
        if (cursor instanceof Map<?, ?> existing && cursor != map) {
          ((Map<String, Object>) existing).clear();
          ((Map<String, Object>) existing).putAll(map);
          map = (Map<String, Object>) existing;
        }
        cursor = map;
        String key = String.valueOf(token);
        Object child = map.get(key);
        if (child == null) {
          child = nextToken instanceof Integer ? new ArrayList<>() : new LinkedHashMap<String, Object>();
          map.put(key, child);
        }
        cursor = child;
      }
    }
    Object last = tokens.get(tokens.size() - 1);
    if (last instanceof Integer index && cursor instanceof List<?> list) {
      List<Object> mutable = (List<Object>) list;
      while (mutable.size() <= index) {
        mutable.add(null);
      }
      mutable.set(index, value);
    } else if (cursor instanceof Map<?, ?>) {
      ((Map<String, Object>) cursor).put(String.valueOf(last), value);
    }
    return current;
  }

  private static Object coerce(Field field) {
    String type = field.type() == null ? "string" : field.type();
    String value = field.value() == null ? "" : field.value();
    return switch (type) {
      case "number" -> {
        try { yield Double.parseDouble(value); } catch (Exception e) { yield value; }
      }
      case "integer" -> {
        try { yield Integer.parseInt(value); } catch (Exception e) { yield value; }
      }
      case "boolean" -> Boolean.parseBoolean(value);
      case "null" -> null;
      case "object", "array" -> Jsons.parse(value);
      default -> value;
    };
  }

  private static String detectType(Object value) {
    if (value == null) return "null";
    if (value instanceof Boolean) return "boolean";
    if (value instanceof Integer || value instanceof Long) return "integer";
    if (value instanceof Number) return "number";
    if (value instanceof List) return "array";
    if (value instanceof Map) return "object";
    return "string";
  }

  private static String stringify(Object value) {
    if (value == null) return "";
    if (value instanceof String text) return text;
    if (value instanceof Number || value instanceof Boolean) return String.valueOf(value);
    return Jsons.write(value);
  }
}

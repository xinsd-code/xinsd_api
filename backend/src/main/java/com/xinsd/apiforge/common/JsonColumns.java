package com.xinsd.apiforge.common;

import com.fasterxml.jackson.core.type.TypeReference;

import java.util.List;
import java.util.Map;

public final class JsonColumns {
  private JsonColumns() {}

  public static List<Object> list(Object json) {
    if (json == null) {
      return new java.util.ArrayList<>();
    }
    if (json instanceof List<?> list) {
      return new java.util.ArrayList<>(list);
    }
    String text = String.valueOf(json);
    if (text.isBlank() || "null".equals(text)) {
      return new java.util.ArrayList<>();
    }
    List<Object> parsed = Jsons.read(text, new TypeReference<>() {});
    return parsed == null ? new java.util.ArrayList<>() : parsed;
  }

  public static Map<String, Object> object(Object json) {
    if (json == null) {
      return new java.util.LinkedHashMap<>();
    }
    if (json instanceof Map<?, ?>) {
      return Jsons.map(json);
    }
    String text = String.valueOf(json);
    if (text.isBlank() || "null".equals(text)) {
      return new java.util.LinkedHashMap<>();
    }
    Map<String, Object> parsed = Jsons.read(text, new TypeReference<>() {});
    return parsed == null ? new java.util.LinkedHashMap<>() : parsed;
  }

  public static String writeList(Object value) {
    return Jsons.write(value == null ? List.of() : value);
  }

  public static String writeObject(Object value) {
    return Jsons.write(value == null ? Map.of() : value);
  }
}

package com.xinsd.apiforge.common;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class Values {
  private Values() {}

  public static boolean blank(Object value) {
    return value == null || String.valueOf(value).isBlank();
  }

  public static String str(Object value, String fallback) {
    if (value == null) {
      return fallback;
    }
    String text = String.valueOf(value);
    return text.equals("null") ? fallback : text;
  }

  public static String trim(Object value, String fallback) {
    if (value == null) {
      return fallback;
    }
    String text = String.valueOf(value).trim();
    return text.isEmpty() || "null".equals(text) ? fallback : text;
  }

  public static boolean bool(Object value, boolean fallback) {
    if (value == null) {
      return fallback;
    }
    if (value instanceof Boolean bool) {
      return bool;
    }
    String text = String.valueOf(value).trim();
    // 与 str/trim 一致：字面量 "null" 视为缺省回落
    if (text.isEmpty() || "null".equalsIgnoreCase(text)) {
      return fallback;
    }
    if ("false".equalsIgnoreCase(text) || "0".equals(text) || "off".equalsIgnoreCase(text) || "no".equalsIgnoreCase(text)) {
      return false;
    }
    if ("true".equalsIgnoreCase(text) || "1".equals(text) || "on".equalsIgnoreCase(text) || "yes".equalsIgnoreCase(text)) {
      return true;
    }
    return fallback;
  }

  public static int integer(Object value, int fallback) {
    if (value instanceof Number number) {
      return number.intValue();
    }
    try {
      return value == null || String.valueOf(value).isBlank() ? fallback : Integer.parseInt(String.valueOf(value).trim());
    } catch (Exception e) {
      return fallback;
    }
  }

  public static Integer integerOrNull(Object value) {
    if (value == null || String.valueOf(value).isBlank()) {
      return null;
    }
    if (value instanceof Number number) {
      return number.intValue();
    }
    try {
      return Integer.parseInt(String.valueOf(value).trim());
    } catch (Exception e) {
      return null;
    }
  }

  public static Map<String, Object> map(Object value) {
    return Jsons.map(value == null ? Map.of() : value);
  }

  public static List<Object> list(Object value) {
    if (value == null) {
      return new ArrayList<>();
    }
    if (value instanceof Collection<?> collection) {
      return new ArrayList<>(collection);
    }
    return Jsons.list(value);
  }

  public static Map<String, Object> copy(Map<String, Object> source) {
    return source == null ? new LinkedHashMap<>() : new LinkedHashMap<>(source);
  }

  public static String upper(Object value, String fallback) {
    String text = trim(value, fallback);
    return text == null ? fallback : text.toUpperCase();
  }
}

package com.xinsd.apiforge.common;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class Jsons {
  public static final ObjectMapper MAPPER = new ObjectMapper()
      .findAndRegisterModules()
      .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);

  private Jsons() {}

  public static String write(Object value) {
    try {
      if (value == null) {
        return "null";
      }
      if (value instanceof String text) {
        return text;
      }
      return MAPPER.writeValueAsString(value);
    } catch (Exception e) {
      throw new IllegalStateException("JSON 序列化失败", e);
    }
  }

  public static String writePretty(Object value) {
    try {
      return MAPPER.writerWithDefaultPrettyPrinter().writeValueAsString(value);
    } catch (Exception e) {
      throw new IllegalStateException("JSON 序列化失败", e);
    }
  }

  public static <T> T read(String json, Class<T> type) {
    if (json == null || json.isBlank()) {
      return null;
    }
    try {
      return MAPPER.readValue(json, type);
    } catch (Exception e) {
      throw new IllegalArgumentException("JSON 解析失败", e);
    }
  }

  public static <T> T read(String json, TypeReference<T> type) {
    if (json == null || json.isBlank()) {
      return null;
    }
    try {
      return MAPPER.readValue(json, type);
    } catch (Exception e) {
      throw new IllegalArgumentException("JSON 解析失败", e);
    }
  }

  public static Object parse(String json) {
    if (json == null || json.isBlank()) {
      return null;
    }
    try {
      return MAPPER.readValue(json, Object.class);
    } catch (Exception e) {
      return json;
    }
  }

  public static Map<String, Object> map(Object value) {
    if (value instanceof Map<?, ?> raw) {
      Map<String, Object> result = new LinkedHashMap<>();
      raw.forEach((k, v) -> result.put(String.valueOf(k), v));
      return result;
    }
    return MAPPER.convertValue(value, new TypeReference<>() {});
  }

  @SuppressWarnings("unchecked")
  public static List<Object> list(Object value) {
    if (value instanceof List<?> raw) {
      return (List<Object>) raw;
    }
    return MAPPER.convertValue(value, new TypeReference<>() {});
  }

  public static Object deepClone(Object value) {
    if (value == null) {
      return null;
    }
    try {
      return MAPPER.readValue(MAPPER.writeValueAsBytes(value), Object.class);
    } catch (Exception e) {
      throw new IllegalStateException("克隆失败", e);
    }
  }
}

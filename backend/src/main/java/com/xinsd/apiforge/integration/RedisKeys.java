package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.Jsons;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class RedisKeys {
  private static final Pattern TOKEN = Pattern.compile("\\{\\{\\s*([^}]+?)\\s*\\}\\}");

  private RedisKeys() {}

  public static String resolveKeyRule(String rule, Object params) {
    if (rule == null) {
      return "";
    }
    Matcher matcher = TOKEN.matcher(rule);
    StringBuffer buffer = new StringBuffer();
    while (matcher.find()) {
      matcher.appendReplacement(buffer, Matcher.quoteReplacement(stringify(resolvePath(params, matcher.group(1).trim()))));
    }
    matcher.appendTail(buffer);
    return buffer.toString();
  }

  public static String buildCacheKey(String forwardId, String keyRule, Object params) {
    String resolved = resolveKeyRule(keyRule, params).trim();
    if (resolved.isEmpty()) {
      throw new IllegalArgumentException("Redis Key 规则解析后为空");
    }
    return forwardId + ":" + resolved + ":" + fingerprint(params);
  }

  /**
   * 整份入参的规范 JSON 做 SHA-256，取前 16 字节。
   * 模板替换后的字符串会因冒号拼接撞车，嵌套字段被顶层路径标成已覆盖时也会漏进同一条缓存。
   */
  private static String fingerprint(Object params) {
    try {
      byte[] digest = java.security.MessageDigest.getInstance("SHA-256")
          .digest(Jsons.write(canonicalize(params)).getBytes(java.nio.charset.StandardCharsets.UTF_8));
      StringBuilder hex = new StringBuilder();
      for (int i = 0; i < 16; i++) {
        hex.append(String.format("%02x", digest[i]));
      }
      return hex.toString();
    } catch (java.security.NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private static Object canonicalize(Object value) {
    if (value instanceof Map<?, ?> map) {
      java.util.TreeMap<String, Object> sorted = new java.util.TreeMap<>();
      for (Map.Entry<?, ?> entry : map.entrySet()) {
        sorted.put(String.valueOf(entry.getKey()), canonicalize(entry.getValue()));
      }
      return sorted;
    }
    if (value instanceof List<?> list) {
      java.util.ArrayList<Object> next = new java.util.ArrayList<>();
      for (Object item : list) {
        next.add(canonicalize(item));
      }
      return next;
    }
    return value;
  }

  private static Object resolvePath(Object source, String pathExpression) {
    if (pathExpression == null || pathExpression.isBlank()) {
      return null;
    }
    if (source instanceof Map<?, ?> map && map.containsKey(pathExpression)) {
      return map.get(pathExpression);
    }
    List<String> segments = tokenize(pathExpression);
    Object current = source;
    for (int i = 0; i < segments.size(); i++) {
      String segment = segments.get(i);
      if (current instanceof String text && i > 0) {
        current = Jsons.parse(text);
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

  private static List<String> tokenize(String pathExpression) {
    String normalized = pathExpression.replaceFirst("^\\$?\\.?", "").replaceAll("\\[(\\d+)]", ".$1");
    List<String> segments = new ArrayList<>();
    for (String part : normalized.split("\\.")) {
      if (!part.isBlank()) {
        segments.add(part.trim());
      }
    }
    return segments;
  }

  private static String stringify(Object value) {
    if (value == null) {
      return "";
    }
    if (value instanceof String text) {
      return text;
    }
    if (value instanceof Number || value instanceof Boolean) {
      return String.valueOf(value);
    }
    return Jsons.write(value);
  }
}

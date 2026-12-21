package com.xinsd.apiforge.integration;

import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

public final class VariableResolver {
  private VariableResolver() {}

  /** 变量名后向断言：#变量 的变量名边界（名称字符为字母/数字/下划线/中文） */
  private static final String NAME_BOUNDARY = "(?![A-Za-z0-9_\\u4e00-\\u9fa5])";

  public static String resolve(String text, List<Map<String, Object>> variables) {
    if (text == null) {
      return text;
    }
    String resolved = text;
    if (variables != null) {
      for (Map<String, Object> variable : variables) {
        String key = String.valueOf(variable.getOrDefault("key", ""));
        Object value = variable.get("value");
        if (key.isBlank() || "null".equals(key) || value == null) {
          continue;
        }
        // 支持 #变量 与 {{变量}} 两种引用语法，后者为兼容既有配置保留
        String quotedKey = Pattern.quote(key);
        resolved = resolved.replaceAll("#" + quotedKey + NAME_BOUNDARY, Matcher.quoteReplacement(String.valueOf(value)));
        resolved = resolved.replaceAll("\\{\\{" + quotedKey + "}}", Matcher.quoteReplacement(String.valueOf(value)));
      }
    }
    return resolved;
  }

  public static String substitutePathParams(String text, Map<String, String> pathParams) {
    if (text == null || pathParams == null) {
      return text;
    }
    String resolved = text;
    for (Map.Entry<String, String> entry : pathParams.entrySet()) {
      String value = Matcher.quoteReplacement(entry.getValue());
      resolved = resolved.replaceAll("\\{\\{" + Pattern.quote(entry.getKey()) + "}}", value);
      resolved = resolved.replaceAll(":" + Pattern.quote(entry.getKey()) + "\\b", value);
      resolved = resolved.replaceAll("(?<!\\{)\\{" + Pattern.quote(entry.getKey()) + "}(?!})", value);
    }
    return resolved;
  }

  private static final class Matcher {
    static String quoteReplacement(String value) {
      return java.util.regex.Matcher.quoteReplacement(value);
    }
  }
}

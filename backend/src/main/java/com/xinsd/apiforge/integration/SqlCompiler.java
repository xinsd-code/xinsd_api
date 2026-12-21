package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;

public final class SqlCompiler {
  private SqlCompiler() {}

  public static Map<String, Object> compile(String engine, String sqlTemplate, List<Object> paramBindings, List<Object> customParams, Map<String, Object> inputValues) {
    boolean redisEngine = "redis".equals(engine);
    List<Object> values = new ArrayList<>();
    List<Map<String, Object>> resolvedBindings = new ArrayList<>();
    Matcher matcher = SqlSupport.VARIABLE.matcher(sqlTemplate == null ? "" : sqlTemplate);
    StringBuffer sql = new StringBuffer();
    while (matcher.find()) {
      String variableKey = matcher.group(1).trim();
      Map<String, Object> resolved = resolveBinding(variableKey, paramBindings, customParams, inputValues);
      if (!redisEngine) {
        values.add(resolved.get("value"));
      }
      Map<String, Object> debug = new LinkedHashMap<>();
      debug.put("variableKey", variableKey);
      debug.put("source", resolved.get("source"));
      debug.put("value", resolved.get("value"));
      resolvedBindings.add(debug);
      if (redisEngine) {
        matcher.appendReplacement(sql, Matcher.quoteReplacement(inlineRedis(variableKey, resolved.get("value"))));
      } else {
        matcher.appendReplacement(sql, Matcher.quoteReplacement("?"));
      }
    }
    matcher.appendTail(sql);
    String compiledSql = sql.toString();
    String previewSql = compiledSql;
    if (redisEngine) {
      // Redis 命令已内联取值，preview 与执行命令相同；不能走 ? 替换，否则取值里的 ? 会被误当占位符
    } else {
      // JDBC PreparedStatement 只认 ?。PostgreSQL 的 $n 由驱动在协议层处理，SQL 文本里写 $n 绑不上参数。
      Matcher previewMatcher = java.util.regex.Pattern.compile("\\?").matcher(compiledSql);
      java.util.List<int[]> literals = SqlSupport.singleQuoteLiteralRegions(compiledSql);
      StringBuffer previewBuffer = new StringBuffer();
      int previewIndex = 0;
      while (previewMatcher.find()) {
        // 字面量里的 ? 不是占位符，原样保留防错位
        if (SqlSupport.insideRegion(literals, previewMatcher.start())) {
          continue;
        }
        Object value = previewIndex < resolvedBindings.size() ? resolvedBindings.get(previewIndex).get("value") : null;
        previewIndex += 1;
        previewMatcher.appendReplacement(previewBuffer, Matcher.quoteReplacement(quote(value)));
      }
      previewMatcher.appendTail(previewBuffer);
      previewSql = previewBuffer.toString();
    }
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("sql", compiledSql);
    result.put("values", values);
    result.put("previewSql", previewSql);
    result.put("resolvedBindings", resolvedBindings);
    return result;
  }

  public static Map<String, Object> executeWithPreview(
      ExternalDatabaseClient client,
      Map<String, Object> instance,
      String sqlTemplate,
      List<Object> paramBindings,
      List<Object> customParams,
      Map<String, Object> inputValues,
      Integer previewLimit
  ) {
    String engine = String.valueOf(instance.get("type"));
    boolean sqlEngine = "mysql".equals(engine) || "pgsql".equals(engine);
    Map<String, Object> compiled = compile(engine, sqlTemplate, paramBindings, customParams, inputValues);
    String normalizedSql = SqlSupport.normalizeSqlForExecution(engine, String.valueOf(compiled.get("sql")));
    String normalizedPreview = SqlSupport.normalizeSqlForExecution(engine, String.valueOf(compiled.get("previewSql")));
    @SuppressWarnings("unchecked")
    List<Object> values = (List<Object>) compiled.get("values");
    String executable = normalizedSql;
    String previewSql = normalizedPreview;
    if (previewLimit != null && previewLimit > 0 && sqlEngine) {
      String base = normalizedSql.trim().replaceAll(";+\\s*$", "");
      String basePreview = normalizedPreview.trim().replaceAll(";+\\s*$", "");
      executable = "SELECT * FROM (" + base + ") AS __db_api_preview LIMIT " + previewLimit;
      previewSql = "SELECT * FROM (" + basePreview + ") AS __db_api_preview LIMIT " + previewLimit;
    }
    Map<String, Object> result;
    boolean usedFallback = false;
    try {
      result = client.query(instance, executable, values);
    } catch (Exception e) {
      if (previewLimit == null || previewLimit <= 0 || !sqlEngine) {
        throw e;
      }
      result = client.query(instance, normalizedSql, values);
      @SuppressWarnings("unchecked")
      List<Map<String, Object>> rows = (List<Map<String, Object>>) result.get("rows");
      result = new LinkedHashMap<>(result);
      result.put("rows", rows.subList(0, Math.min(rows.size(), previewLimit)));
      result.put("summary", "预览已截断，展示前 " + previewLimit + " 行");
      usedFallback = true;
    }
    if (previewLimit != null && previewLimit > 0 && "redis".equals(engine)) {
      // Redis 命令无法用子查询包装限行，预览行数在结果上内存截断
      @SuppressWarnings("unchecked")
      List<Map<String, Object>> rows = (List<Map<String, Object>>) result.get("rows");
      if (rows.size() > previewLimit) {
        result = new LinkedHashMap<>(result);
        result.put("rows", rows.subList(0, previewLimit));
        result.put("summary", "预览已截断，展示前 " + previewLimit + " 行");
      }
    }
    Map<String, Object> debug = new LinkedHashMap<>();
    debug.put("engine", engine);
    debug.put("datasource", instance.get("name"));
    debug.put("sql", executable);
    debug.put("previewSql", previewSql);
    debug.put("values", values);
    debug.put("resolvedBindings", compiled.get("resolvedBindings"));
    debug.put("previewLimit", previewLimit);
    debug.put("usedFallbackPreview", usedFallback);
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("result", result);
    payload.put("debug", debug);
    return payload;
  }

  private static Map<String, Object> resolveBinding(String variableKey, List<Object> bindings, List<Object> customParams, Map<String, Object> inputValues) {
    Map<String, Object> binding = null;
    for (Object item : bindings == null ? List.of() : bindings) {
      Map<String, Object> map = Jsons.map(item);
      if (variableKey.equals(map.get("variableKey"))) {
        binding = map;
        break;
      }
    }
    Map<String, Object> custom = findParam(customParams, binding == null ? variableKey : Values.trim(binding.get("customParamKey"), variableKey));
    Map<String, Object> result = new LinkedHashMap<>();
    if (binding != null && binding.containsKey("staticValue")) {
      result.put("source", "固定静态值");
      result.put("value", coerce(custom, binding.get("staticValue")));
      return result;
    }
    Object raw = null;
    if (binding != null && binding.get("customParamKey") != null) {
      raw = first(inputValues, String.valueOf(binding.get("customParamKey")), variableKey);
    } else if (inputValues != null) {
      raw = inputValues.get(variableKey);
    }
    if (raw == null && custom != null) {
      raw = custom.get("defaultValue");
    }
    result.put("source", custom != null ? "入参 " + custom.get("key") : "变量 " + variableKey);
    result.put("value", coerce(custom, raw));
    return result;
  }

  private static Map<String, Object> findParam(List<Object> customParams, String key) {
    for (Object item : customParams == null ? List.of() : customParams) {
      Map<String, Object> map = Jsons.map(item);
      if (key.equals(map.get("key"))) {
        return map;
      }
    }
    return null;
  }

  private static Object first(Map<String, Object> input, String... keys) {
    if (input == null) {
      return null;
    }
    for (String key : keys) {
      if (input.containsKey(key) && input.get(key) != null) {
        return input.get(key);
      }
    }
    return null;
  }

  private static Object coerce(Map<String, Object> param, Object value) {
    if (value == null) {
      return null;
    }
    String type = param == null ? "" : Values.trim(param.get("type"), "string");
    String label = paramLabel(param);
    return switch (type) {
      case "integer" -> parseInteger(label, value);
      case "number" -> parseNumber(label, value);
      case "boolean" -> parseBoolean(label, value);
      case "array" -> {
        if (value instanceof List<?> list) yield list;
        String raw = String.valueOf(value).trim();
        if (raw.isBlank()) yield List.of();
        Object parsed = Jsons.parse(raw);
        yield parsed instanceof List<?> list ? list : List.of(parsed);
      }
      default -> value instanceof String ? value : String.valueOf(value);
    };
  }

  private static String paramLabel(Map<String, Object> param) {
    if (param == null) {
      return "参数";
    }
    String key = Values.trim(param.get("key"), "");
    return key.isBlank() ? "参数" : "参数 " + key;
  }

  private static Object parseInteger(String label, Object value) {
    String text = String.valueOf(value).trim();
    if (text.isEmpty()) {
      return null;
    }
    try {
      return Integer.parseInt(text);
    } catch (NumberFormatException e) {
      throw new IllegalArgumentException(label + " 需要整数");
    }
  }

  private static Object parseNumber(String label, Object value) {
    String text = String.valueOf(value).trim();
    if (text.isEmpty()) {
      return null;
    }
    try {
      return Double.parseDouble(text);
    } catch (NumberFormatException e) {
      throw new IllegalArgumentException(label + " 需要数字");
    }
  }

  private static Object parseBoolean(String label, Object value) {
    if (value instanceof Boolean bool) {
      return bool;
    }
    String text = String.valueOf(value).trim().toLowerCase();
    if (text.isEmpty()) {
      return null;
    }
    if (List.of("true", "1", "yes", "on").contains(text)) {
      return true;
    }
    if (List.of("false", "0", "no", "off").contains(text)) {
      return false;
    }
    throw new IllegalArgumentException(label + " 需要布尔值");
  }

  /** Redis 命令没有占位符绑参，变量值直接内联进命令文本；含空白/引号的取值会破坏 tokenizeRedis 的切分，直接拒绝（宁可误拒不可漏放）。 */
  private static String inlineRedis(String variableKey, Object value) {
    if (value == null) {
      throw new IllegalArgumentException("Redis 命令变量 {{" + variableKey + "}} 缺少取值");
    }
    if (value instanceof List<?> list) {
      if (list.isEmpty()) {
        throw new IllegalArgumentException("Redis 命令变量 {{" + variableKey + "}} 展开后为空");
      }
      List<String> parts = new ArrayList<>();
      for (Object item : list) {
        parts.add(inlineRedis(variableKey, item));
      }
      return String.join(" ", parts);
    }
    String text = String.valueOf(value);
    if (text.contains("\"") || text.contains("'")) {
      throw new IllegalArgumentException("Redis 命令变量 {{" + variableKey + "}} 的取值不能包含引号");
    }
    if (text.chars().anyMatch(Character::isWhitespace)) {
      throw new IllegalArgumentException("Redis 命令变量 {{" + variableKey + "}} 的取值不能包含空白字符");
    }
    return text;
  }

  private static String quote(Object value) {
    if (value == null) return "NULL";
    if (value instanceof Number number) return String.valueOf(number);
    if (value instanceof Boolean bool) return bool ? "TRUE" : "FALSE";
    if (value instanceof List<?> list) {
      List<String> parts = new ArrayList<>();
      for (Object item : list) {
        parts.add(quote(item));
      }
      return "(" + String.join(", ", parts) + ")";
    }
    return "'" + String.valueOf(value).replace("'", "''") + "'";
  }
}

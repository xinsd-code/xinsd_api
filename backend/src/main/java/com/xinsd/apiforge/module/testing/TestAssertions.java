package com.xinsd.apiforge.module.testing;

import com.fasterxml.jackson.databind.JsonNode;
import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Jsons;
import java.util.*;

public final class TestAssertions {
  private TestAssertions() {}
  public static void validate(List<TestDefinition.Assertion> rules) {
    if (rules == null || rules.isEmpty() || rules.size() > 50) throw ApiException.badRequest("请配置 1～50 条断言");
    for (var rule : rules) {
      if (rule == null || !Set.of("status", "duration", "body").contains(Objects.toString(rule.target(), "")) ||
          !Set.of("equals", "notEquals", "contains", "exists", "lt", "lte", "gte").contains(Objects.toString(rule.operator(), ""))) {
        throw ApiException.badRequest("不支持的断言类型或比较方式");
      }
      if ("body".equals(rule.target())) {
        try { com.fasterxml.jackson.core.JsonPointer.compile(Objects.toString(rule.path(), "")); }
        catch (IllegalArgumentException e) { throw ApiException.badRequest("JSON 路径须为 JSON Pointer，例如 /data/0/id"); }
      }
      if (Set.of("lt", "lte", "gte").contains(rule.operator()) && !(rule.expected() instanceof Number)) throw ApiException.badRequest("数值比较的预期值必须是数字");
      if ("contains".equals(rule.operator()) && !(rule.expected() instanceof String)) throw ApiException.badRequest("包含断言的预期值必须是字符串");
    }
  }

  public static List<Map<String, Object>> evaluate(List<TestDefinition.Assertion> rules, int status, long duration, Object body) {
    JsonNode tree = Jsons.MAPPER.valueToTree(body);
    List<Map<String, Object>> results = new ArrayList<>();
    for (var rule : rules) {
      JsonNode actual = switch (rule.target()) {
        case "status" -> Jsons.MAPPER.valueToTree(status);
        case "duration" -> Jsons.MAPPER.valueToTree(duration);
        default -> tree.at(Objects.toString(rule.path(), ""));
      };
      JsonNode expected = Jsons.MAPPER.valueToTree(rule.expected());
      boolean equal = actual.isNumber() && expected.isNumber()
          ? actual.decimalValue().compareTo(expected.decimalValue()) == 0 : actual.equals(expected);
      boolean pass = !actual.isMissingNode() && switch (rule.operator()) {
        case "exists" -> true;
        case "equals" -> equal;
        case "notEquals" -> !equal;
        case "contains" -> actual.isTextual() && actual.textValue().contains(expected.asText());
        case "lt" -> actual.isNumber() && actual.decimalValue().compareTo(expected.decimalValue()) < 0;
        case "lte" -> actual.isNumber() && actual.decimalValue().compareTo(expected.decimalValue()) <= 0;
        case "gte" -> actual.isNumber() && actual.decimalValue().compareTo(expected.decimalValue()) >= 0;
        default -> false;
      };
      Map<String, Object> result = new LinkedHashMap<>();
      result.put("target", rule.target()); result.put("path", rule.path()); result.put("operator", rule.operator());
      result.put("expected", rule.expected()); result.put("actual", actual.isMissingNode() ? "（字段不存在）" : preview(actual));
      result.put("passed", pass); results.add(result);
    }
    return results;
  }
  private static JsonNode preview(JsonNode value) {
    String text = value.toString();
    return text.length() <= 4000 ? value : Jsons.MAPPER.getNodeFactory().textNode(text.substring(0, 4000) + "…（实际值预览已截断）");
  }

}

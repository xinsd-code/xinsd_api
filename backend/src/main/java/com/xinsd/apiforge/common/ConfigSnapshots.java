package com.xinsd.apiforge.common;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.util.ArrayList;
import java.util.List;

public final class ConfigSnapshots {
  private ConfigSnapshots() {}

  /** JSON 树语义比较：列键序与序列化顺序无关，结构相等即视为相同配置 */
  public static boolean sameJson(String incoming, String stored) {
    if (incoming == null || stored == null) {
      return incoming == null && stored == null;
    }
    try {
      JsonNode left = Jsons.MAPPER.readTree(incoming);
      JsonNode right = Jsons.MAPPER.readTree(stored);
      return left.equals(right);
    } catch (Exception e) {
      return incoming.equals(stored);
    }
  }

  /** 去掉 JSON 对象顶层的 null 值键：不同序列化路径对"无此字段"的表达可能是显式 null，比较前先统一 */
  public static String withoutTopLevelNulls(String json) {
    if (json == null) {
      return null;
    }
    try {
      JsonNode node = Jsons.MAPPER.readTree(json);
      if (node instanceof ObjectNode obj) {
        List<String> names = new ArrayList<>();
        obj.fieldNames().forEachRemaining(names::add);
        for (String name : names) {
          if (obj.get(name).isNull()) {
            obj.remove(name);
          }
        }
      }
      return Jsons.MAPPER.writeValueAsString(node);
    } catch (Exception e) {
      return json;
    }
  }

  /** 归一化后的 JSON 树语义比较（两侧都去顶层 null 键再比较） */
  public static boolean sameJsonNormalized(String incoming, String stored) {
    return sameJson(withoutTopLevelNulls(incoming), withoutTopLevelNulls(stored));
  }
}

package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.Jsons;

import java.util.List;
import java.util.Map;

public final class JsonBodyMatcher {
  private JsonBodyMatcher() {}

  public static boolean matchConfiguredJsonBody(String configuredBody, Object actualBody) {
    if (configuredBody == null || configuredBody.isBlank()) {
      return true;
    }
    Object expected;
    try {
      expected = Jsons.MAPPER.readValue(configuredBody, Object.class);
    } catch (Exception e) {
      return true;
    }
    return deepMatch(expected, actualBody);
  }

  private static boolean ignored(Object value) {
    if (value == null) {
      return true;
    }
    if (value instanceof String text) {
      return text.isEmpty();
    }
    if (value instanceof List<?> list) {
      return list.isEmpty() || list.stream().allMatch(JsonBodyMatcher::ignored);
    }
    if (value instanceof Map<?, ?> map) {
      return map.isEmpty() || map.values().stream().allMatch(JsonBodyMatcher::ignored);
    }
    return false;
  }

  private static boolean deepMatch(Object expected, Object actual) {
    if (ignored(expected)) {
      return true;
    }
    if (expected instanceof List<?> expectedList) {
      if (!(actual instanceof List<?> actualList)) {
        return false;
      }
      for (int i = 0; i < expectedList.size(); i++) {
        Object actualItem = i < actualList.size() ? actualList.get(i) : null;
        if (!deepMatch(expectedList.get(i), actualItem)) {
          return false;
        }
      }
      return true;
    }
    if (expected instanceof Map<?, ?> expectedMap) {
      if (!(actual instanceof Map<?, ?> actualMap)) {
        return false;
      }
      for (Map.Entry<?, ?> entry : expectedMap.entrySet()) {
        if (!deepMatch(entry.getValue(), actualMap.get(entry.getKey()))) {
          return false;
        }
      }
      return true;
    }
    if (expected != null && expected.equals(actual)) {
      return true;
    }
    return String.valueOf(expected).equals(String.valueOf(actual == null ? "" : actual));
  }
}

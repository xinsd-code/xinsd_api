package com.xinsd.apiforge.module.testing;

import java.util.List;
import java.util.Map;

public record TestDefinition(String name, String targetType, String targetId, String projectId,
    Map<String, Object> params, Map<String, String> headers, String body, List<Assertion> assertions) {
  public record Assertion(String target, String path, String operator, Object expected) {}
}

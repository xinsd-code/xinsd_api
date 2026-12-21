package com.xinsd.apiforge.module.forward.dto;

import java.util.Map;

public record ForwardExecution(Integer status, Map<String, String> headers, Object data, Map<String, Object> meta) {
  @SuppressWarnings("unchecked")
  public static ForwardExecution from(Map<String, Object> map) {
    return new ForwardExecution(
        map.get("status") instanceof Number number ? number.intValue() : null,
        (Map<String, String>) map.get("headers"),
        map.get("data"),
        (Map<String, Object>) map.get("meta")
    );
  }
}

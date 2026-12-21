package com.xinsd.apiforge.module.mock.dto;

import java.util.List;
import java.util.Map;

public record MockRequest(
    String action,
    String id,
    String name,
    String path,
    String method,
    String description,
    Boolean enabled,
    List<Object> requestHeaders,
    List<Object> requestParams,
    String requestBody,
    Integer responseStatus,
    List<Object> responseHeaders,
    String responseBody,
    Integer responseDelay,
    Boolean isStream,
    Map<String, Object> streamConfig,
    List<Object> scenarios,
    String apiGroup
) {}

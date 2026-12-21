package com.xinsd.apiforge.module.apiclient.dto;

import java.util.List;
import java.util.Map;

public record ApiClientResponse(
    String id,
    String name,
    String url,
    String method,
    String description,
    List<Object> requestHeaders,
    List<Object> requestParams,
    String requestBody,
    Map<String, Object> sample,
    String apiGroup,
    String createdAt,
    String updatedAt
) {}

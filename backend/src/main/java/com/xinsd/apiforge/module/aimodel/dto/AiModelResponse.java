package com.xinsd.apiforge.module.aimodel.dto;

import java.util.List;

public record AiModelResponse(
    String id,
    String name,
    String modelType,
    String baseUrl,
    String authType,
    List<Object> modelIds,
    String defaultModelId,
    boolean isDefault,
    String createdAt,
    String updatedAt,
    String authToken,
    String authHeaderName
) {}

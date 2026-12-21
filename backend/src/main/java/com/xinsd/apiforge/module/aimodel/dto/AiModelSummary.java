package com.xinsd.apiforge.module.aimodel.dto;

import java.util.List;

public record AiModelSummary(
    String id,
    String name,
    String modelType,
    String baseUrl,
    String authType,
    List<Object> modelIds,
    String defaultModelId,
    boolean isDefault,
    String createdAt,
    String updatedAt
) {}

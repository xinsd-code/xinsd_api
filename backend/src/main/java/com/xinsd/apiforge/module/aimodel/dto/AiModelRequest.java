package com.xinsd.apiforge.module.aimodel.dto;

import java.util.List;

public record AiModelRequest(
    String name,
    String modelType,
    String baseUrl,
    String authType,
    String authToken,
    String authHeaderName,
    List<Object> modelIds,
    String defaultModelId,
    Boolean isDefault,
    /** 仅 validate 接口使用：编辑已有模型时 Token 留空表示沿用存储值 */
    String id
) {}

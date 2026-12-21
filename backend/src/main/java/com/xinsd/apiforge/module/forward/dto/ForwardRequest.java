package com.xinsd.apiforge.module.forward.dto;

import java.util.List;
import java.util.Map;

public record ForwardRequest(
    String name,
    String apiGroup,
    String description,
    String method,
    String path,
    List<Object> customParams,
    String targetType,
    String targetId,
    Integer targetVersion,
    List<Object> paramBindings,
    Map<String, Object> orchestration,
    Map<String, Object> redisConfig
) {}

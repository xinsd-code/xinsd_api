package com.xinsd.apiforge.module.databaseinstance.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;
import java.util.Map;

public record DatabaseInstanceResponse(
    String id,
    String name,
    String type,
    String connectionUri,
    @JsonInclude(JsonInclude.Include.NON_NULL) String connectionUriDisplay,
    String ownerId,
    String workspaceId,
    Map<String, Object> metricMappings,
    @JsonInclude(JsonInclude.Include.NON_NULL) Map<String, Object> semanticModel,
    @JsonInclude(JsonInclude.Include.NON_NULL) List<String> enabledTables,
    String createdAt,
    String updatedAt,
    String username,
    String password
) {}

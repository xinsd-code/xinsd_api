package com.xinsd.apiforge.module.databaseinstance.dto;

import java.util.List;
import java.util.Map;

public record DatabaseInstanceRequest(
    String id,
    String name,
    String type,
    String connectionUri,
    String username,
    String password,
    Map<String, Object> metricMappings,
    Map<String, Object> semanticModel,
    List<String> enabledTables
) {}

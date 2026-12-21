package com.xinsd.apiforge.module.scheduledtask.dto;

import java.util.List;
import java.util.Map;

public record ScheduledTaskDebugRequest(
    String action,
    String apiType,
    String apiId,
    Integer apiVersion,
    Map<String, Object> runParams,
    List<Map<String, Object>> mappings,
    Map<String, Object> databaseSink,
    Map<String, Object> redisSink,
    Object response,
    String recordPath
) {}

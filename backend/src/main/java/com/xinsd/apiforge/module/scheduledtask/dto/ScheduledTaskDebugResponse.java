package com.xinsd.apiforge.module.scheduledtask.dto;

import java.util.List;
import java.util.Map;

public record ScheduledTaskDebugResponse(
    Object response,
    List<Map<String, Object>> fields,
    List<Map<String, Object>> mappedRows,
    Integer databaseRows,
    Integer redisKeys,
    String message,
    List<Map<String, Object>> listPaths
) {}

package com.xinsd.apiforge.module.scheduledtask.dto;

import java.util.List;
import java.util.Map;

public record ScheduledTaskResponse(
    String id,
    String name,
    String description,
    String cron,
    boolean enabled,
    String apiType,
    String apiId,
    Integer apiVersion,
    String jobHandler,
    String recordPath,
    boolean databaseEnabled,
    boolean redisEnabled,
    Map<String, Object> runParams,
    List<Map<String, Object>> mappings,
    Map<String, Object> databaseSink,
    Map<String, Object> redisSink,
    Integer xxlJobId,
    String lastRunAt,
    String lastRunStatus,
    String lastRunMessage,
    String createdAt,
    String updatedAt,
    int currentVersion,
    boolean versionSaved
) {}

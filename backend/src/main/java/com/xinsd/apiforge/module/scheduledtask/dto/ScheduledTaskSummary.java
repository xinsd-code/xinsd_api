package com.xinsd.apiforge.module.scheduledtask.dto;

public record ScheduledTaskSummary(
    String id,
    String name,
    String description,
    String cron,
    boolean enabled,
    String apiType,
    String apiId,
    String jobHandler,
    String recordPath,
    boolean databaseEnabled,
    boolean redisEnabled,
    Integer xxlJobId,
    String lastRunAt,
    String lastRunStatus,
    String lastRunMessage,
    String createdAt,
    String updatedAt
) {}

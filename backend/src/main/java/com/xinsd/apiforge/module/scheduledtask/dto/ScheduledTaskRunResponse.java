package com.xinsd.apiforge.module.scheduledtask.dto;

public record ScheduledTaskRunResponse(
    boolean success,
    int databaseRows,
    int redisKeys,
    String message
) {}

package com.xinsd.apiforge.module.scheduledtask.dto;

public record XxlJobRunResponse(
    long id,
    String status,
    String triggerTime,
    String handleTime,
    String triggerMessage,
    String handleMessage,
    String reason
) {}

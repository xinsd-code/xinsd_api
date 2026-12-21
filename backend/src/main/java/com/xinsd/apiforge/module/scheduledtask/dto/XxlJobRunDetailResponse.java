package com.xinsd.apiforge.module.scheduledtask.dto;

public record XxlJobRunDetailResponse(
    long id,
    String status,
    String triggerMessage,
    String handleMessage,
    String logContent
) {}

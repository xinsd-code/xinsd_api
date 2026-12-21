package com.xinsd.apiforge.module.scheduledtask.dto;

import java.util.Map;

public record ScheduledTaskVersionResponse(
    Long id,
    int version,
    String comment,
    String createdAt,
    boolean current,
    Map<String, Object> config
) {}

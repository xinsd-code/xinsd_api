package com.xinsd.apiforge.module.scheduledtask.dto;

public record XxlNativeJobResponse(
    int id,
    int jobGroup,
    String jobGroupTitle,
    String jobDesc,
    String author,
    String alarmEmail,
    String scheduleType,
    String scheduleConf,
    String executorHandler,
    String executorParam,
    String executorRouteStrategy,
    String childJobId,
    String misfireStrategy,
    String executorBlockStrategy,
    int executorTimeout,
    int executorFailRetryCount,
    int triggerStatus
) {}

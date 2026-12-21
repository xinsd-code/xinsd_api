package com.xinsd.apiforge.module.scheduledtask.dto;

public record XxlNativeJobRequest(
    Integer jobGroup,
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
    Integer executorTimeout,
    Integer executorFailRetryCount
) {}

package com.xinsd.apiforge.module.scheduledtask.dto;

import java.util.List;

public record XxlJobRunReportResponse(
    int jobId,
    int jobGroup,
    String configUrl,
    String logUrl,
    int total,
    int successCount,
    int failCount,
    int runningCount,
    List<XxlJobRunResponse> runs
) {}

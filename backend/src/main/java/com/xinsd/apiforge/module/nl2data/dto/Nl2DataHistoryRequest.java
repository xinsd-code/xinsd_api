package com.xinsd.apiforge.module.nl2data.dto;

import java.util.List;

public record Nl2DataHistoryRequest(
    String id,
    String timestamp,
    String question,
    String title,
    String trigger,
    String sql,
    String summary,
    String datasource,
    String engine,
    List<Object> columns,
    List<Object> rows,
    String prompt
) {}

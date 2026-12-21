package com.xinsd.apiforge.module.dbapi.dto;

import java.util.List;

public record DbApiRequest(
    String name,
    String apiGroup,
    String description,
    String method,
    String path,
    List<Object> customParams,
    String databaseInstanceId,
    String sqlTemplate,
    List<Object> paramBindings
) {}

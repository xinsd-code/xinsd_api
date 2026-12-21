package com.xinsd.apiforge.module.dbapi.dto;

import java.util.Map;

public record DbApiExecuteRequest(Map<String, Object> config, Map<String, Object> runParams, Integer previewLimit) {}

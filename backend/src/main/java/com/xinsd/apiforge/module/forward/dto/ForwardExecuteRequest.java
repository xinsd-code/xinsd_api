package com.xinsd.apiforge.module.forward.dto;

import java.util.Map;

public record ForwardExecuteRequest(Map<String, Object> forwardConfig, Map<String, Object> runParams) {}

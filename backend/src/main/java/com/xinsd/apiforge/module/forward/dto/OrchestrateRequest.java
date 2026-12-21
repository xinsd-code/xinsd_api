package com.xinsd.apiforge.module.forward.dto;

import java.util.Map;

public record OrchestrateRequest(Object sampleData, Map<String, Object> orchestration, Map<String, Object> context, String mode, String nodeId, Boolean force) {}

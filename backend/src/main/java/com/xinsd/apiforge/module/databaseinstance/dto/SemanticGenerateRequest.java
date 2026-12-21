package com.xinsd.apiforge.module.databaseinstance.dto;

import java.util.Map;

public record SemanticGenerateRequest(Boolean persist, String collection, Map<String, Object> selectedModel) {}

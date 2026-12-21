package com.xinsd.apiforge.module.auth.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record AuthInitResponse(boolean sessionInitialized, String userId, String workspaceId, String message) {}

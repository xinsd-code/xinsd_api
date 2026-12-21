package com.xinsd.apiforge.security;

public class SessionContext {
  private final String sessionId;
  private final String userId;
  private final String workspaceId;

  private final String agentTokenId;

  public SessionContext(String sessionId, String userId, String workspaceId) {
    this(sessionId, userId, workspaceId, null);
  }

  public SessionContext(String sessionId, String userId, String workspaceId, String agentTokenId) {
    if (workspaceId == null || workspaceId.isBlank()) throw new IllegalArgumentException("工作区不能为空");
    this.agentTokenId = agentTokenId;
    this.sessionId = sessionId;
    this.userId = userId;
    this.workspaceId = workspaceId;
  }

  public String getAgentTokenId() { return agentTokenId; }

  public String getSessionId() {
    return sessionId;
  }

  public String getUserId() {
    return userId;
  }

  public String getWorkspaceId() {
    return workspaceId;
  }
}

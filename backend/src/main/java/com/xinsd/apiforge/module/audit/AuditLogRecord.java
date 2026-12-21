package com.xinsd.apiforge.module.audit;

public class AuditLogRecord {
  private String id;
  private String actor;
  private String agentTokenId;
  public String getAgentTokenId() { return agentTokenId; }
  public void setAgentTokenId(String id) { this.agentTokenId = id; }
  private String workspaceId;
  private String module;
  private String action;
  private String target;
  private Integer status;
  private String createdAt;

  public String getId() { return id; }
  public void setId(String id) { this.id = id; }
  public String getActor() { return actor; }
  public void setActor(String actor) { this.actor = actor; }
  public String getWorkspaceId() { return workspaceId; }
  public void setWorkspaceId(String workspaceId) { this.workspaceId = workspaceId; }
  public String getModule() { return module; }
  public void setModule(String module) { this.module = module; }
  public String getAction() { return action; }
  public void setAction(String action) { this.action = action; }
  public String getTarget() { return target; }
  public void setTarget(String target) { this.target = target; }
  public Integer getStatus() { return status; }
  public void setStatus(Integer status) { this.status = status; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}

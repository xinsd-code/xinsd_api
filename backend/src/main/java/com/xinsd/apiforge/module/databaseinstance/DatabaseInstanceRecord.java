package com.xinsd.apiforge.module.databaseinstance;

public class DatabaseInstanceRecord {
  private String id;
  private String name;
  private String type;
  private String connectionUri;
  private String username;
  private String password;
  private String ownerId;
  private String workspaceId;
  private String metricMappings;
  private String semanticModel;
  private String enabledTables;
  private String createdAt;
  private String updatedAt;

  public String getId() { return id; }
  public void setId(String id) { this.id = id; }
  public String getName() { return name; }
  public void setName(String name) { this.name = name; }
  public String getType() { return type; }
  public void setType(String type) { this.type = type; }
  public String getConnectionUri() { return connectionUri; }
  public void setConnectionUri(String connectionUri) { this.connectionUri = connectionUri; }
  public String getUsername() { return username; }
  public void setUsername(String username) { this.username = username; }
  public String getPassword() { return password; }
  public void setPassword(String password) { this.password = password; }
  public String getOwnerId() { return ownerId; }
  public void setOwnerId(String ownerId) { this.ownerId = ownerId; }
  public String getWorkspaceId() { return workspaceId; }
  public void setWorkspaceId(String workspaceId) { this.workspaceId = workspaceId; }
  public String getMetricMappings() { return metricMappings; }
  public void setMetricMappings(String metricMappings) { this.metricMappings = metricMappings; }
  public String getSemanticModel() { return semanticModel; }
  public void setSemanticModel(String semanticModel) { this.semanticModel = semanticModel; }
  public String getEnabledTables() { return enabledTables; }
  public void setEnabledTables(String enabledTables) { this.enabledTables = enabledTables; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
  public String getUpdatedAt() { return updatedAt; }
  public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}

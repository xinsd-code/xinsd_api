package com.xinsd.apiforge.module.official;

public class OfficialApiRecord {
  private String id;
  private String name;
  private String method;
  private String path;
  private String sourceType;
  private String sourceId;
  private String sourceName;
  private String description;
  private String apiGroup;
  private String redisConfig;
  private Integer currentVersion;
  private Integer enabled;
  private String createdAt;
  private String updatedAt;

  public String getId() { return id; }
  public void setId(String id) { this.id = id; }
  public String getName() { return name; }
  public void setName(String name) { this.name = name; }
  public String getMethod() { return method; }
  public void setMethod(String method) { this.method = method; }
  public String getPath() { return path; }
  public void setPath(String path) { this.path = path; }
  public String getSourceType() { return sourceType; }
  public void setSourceType(String sourceType) { this.sourceType = sourceType; }
  public String getSourceId() { return sourceId; }
  public void setSourceId(String sourceId) { this.sourceId = sourceId; }
  public String getSourceName() { return sourceName; }
  public void setSourceName(String sourceName) { this.sourceName = sourceName; }
  public String getDescription() { return description; }
  public void setDescription(String description) { this.description = description; }
  public String getApiGroup() { return apiGroup; }
  public void setApiGroup(String apiGroup) { this.apiGroup = apiGroup; }
  public String getRedisConfig() { return redisConfig; }
  public void setRedisConfig(String redisConfig) { this.redisConfig = redisConfig; }
  public Integer getCurrentVersion() { return currentVersion; }
  public void setCurrentVersion(Integer currentVersion) { this.currentVersion = currentVersion; }
  public Integer getEnabled() { return enabled; }
  public void setEnabled(Integer enabled) { this.enabled = enabled; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
  public String getUpdatedAt() { return updatedAt; }
  public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}

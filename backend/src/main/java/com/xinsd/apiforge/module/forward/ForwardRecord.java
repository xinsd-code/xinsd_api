package com.xinsd.apiforge.module.forward;

public class ForwardRecord {
  private String id;
  private String name;
  private String apiGroup;
  private String description;
  private String method;
  private String path;
  private String customParams;
  private String targetType;
  private String targetId;
  private Integer targetVersion;
  private String paramBindings;
  private String orchestration;
  private String redisConfig;
  /** 生效编排版本指针：0=未发布过版本（按实时配置执行），>0=按该版本编排设置快照执行 */
  private Integer currentOrchestrationVersion;
  private String createdAt;
  private String updatedAt;

  public String getId() { return id; }
  public void setId(String id) { this.id = id; }
  public String getName() { return name; }
  public void setName(String name) { this.name = name; }
  public String getApiGroup() { return apiGroup; }
  public void setApiGroup(String apiGroup) { this.apiGroup = apiGroup; }
  public String getDescription() { return description; }
  public void setDescription(String description) { this.description = description; }
  public String getMethod() { return method; }
  public void setMethod(String method) { this.method = method; }
  public String getPath() { return path; }
  public void setPath(String path) { this.path = path; }
  public String getCustomParams() { return customParams; }
  public void setCustomParams(String customParams) { this.customParams = customParams; }
  public String getTargetType() { return targetType; }
  public void setTargetType(String targetType) { this.targetType = targetType; }
  public String getTargetId() { return targetId; }
  public void setTargetId(String targetId) { this.targetId = targetId; }
  public Integer getTargetVersion() { return targetVersion; }
  public void setTargetVersion(Integer targetVersion) { this.targetVersion = targetVersion; }
  public Integer getCurrentOrchestrationVersion() { return currentOrchestrationVersion; }
  public void setCurrentOrchestrationVersion(Integer currentOrchestrationVersion) { this.currentOrchestrationVersion = currentOrchestrationVersion; }
  public String getParamBindings() { return paramBindings; }
  public void setParamBindings(String paramBindings) { this.paramBindings = paramBindings; }
  public String getOrchestration() { return orchestration; }
  public void setOrchestration(String orchestration) { this.orchestration = orchestration; }
  public String getRedisConfig() { return redisConfig; }
  public void setRedisConfig(String redisConfig) { this.redisConfig = redisConfig; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
  public String getUpdatedAt() { return updatedAt; }
  public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}

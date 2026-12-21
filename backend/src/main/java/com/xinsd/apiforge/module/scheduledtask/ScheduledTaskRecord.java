package com.xinsd.apiforge.module.scheduledtask;

public class ScheduledTaskRecord {
  private String id;
  private String name;
  private String description;
  private String cron;
  private Integer enabled;
  private String apiType;
  private String apiId;
  /** 引用接口的版本固定：null=跟随最新已发布版本 */
  private Integer apiVersion;
  private String runParams;
  private String mappings;
  private String databaseSink;
  private String redisSink;
  private String jobHandler;
  private String recordPath;
  private Integer xxlJobId;
  private String lastRunAt;
  private String lastRunStatus;
  private String lastRunMessage;
  private String workspaceId;
  private String ownerId;
  private String createdAt;
  private String updatedAt;

  public String getId() { return id; }
  public void setId(String id) { this.id = id; }
  public String getName() { return name; }
  public void setName(String name) { this.name = name; }
  public String getDescription() { return description; }
  public void setDescription(String description) { this.description = description; }
  public String getCron() { return cron; }
  public void setCron(String cron) { this.cron = cron; }
  public Integer getEnabled() { return enabled; }
  public void setEnabled(Integer enabled) { this.enabled = enabled; }
  public String getApiType() { return apiType; }
  public void setApiType(String apiType) { this.apiType = apiType; }
  public String getApiId() { return apiId; }
  public void setApiId(String apiId) { this.apiId = apiId; }
  public Integer getApiVersion() { return apiVersion; }
  public void setApiVersion(Integer apiVersion) { this.apiVersion = apiVersion; }
  public String getRunParams() { return runParams; }
  public void setRunParams(String runParams) { this.runParams = runParams; }
  public String getMappings() { return mappings; }
  public void setMappings(String mappings) { this.mappings = mappings; }
  public String getDatabaseSink() { return databaseSink; }
  public void setDatabaseSink(String databaseSink) { this.databaseSink = databaseSink; }
  public String getRedisSink() { return redisSink; }
  public void setRedisSink(String redisSink) { this.redisSink = redisSink; }
  public String getJobHandler() { return jobHandler; }
  public void setJobHandler(String jobHandler) { this.jobHandler = jobHandler; }
  public String getRecordPath() { return recordPath; }
  public void setRecordPath(String recordPath) { this.recordPath = recordPath; }
  public Integer getXxlJobId() { return xxlJobId; }
  public void setXxlJobId(Integer xxlJobId) { this.xxlJobId = xxlJobId; }
  public String getLastRunAt() { return lastRunAt; }
  public void setLastRunAt(String lastRunAt) { this.lastRunAt = lastRunAt; }
  public String getLastRunStatus() { return lastRunStatus; }
  public void setLastRunStatus(String lastRunStatus) { this.lastRunStatus = lastRunStatus; }
  public String getLastRunMessage() { return lastRunMessage; }
  public void setLastRunMessage(String lastRunMessage) { this.lastRunMessage = lastRunMessage; }
  public String getWorkspaceId() { return workspaceId; }
  public void setWorkspaceId(String workspaceId) { this.workspaceId = workspaceId; }
  public String getOwnerId() { return ownerId; }
  public void setOwnerId(String ownerId) { this.ownerId = ownerId; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
  public String getUpdatedAt() { return updatedAt; }
  public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}

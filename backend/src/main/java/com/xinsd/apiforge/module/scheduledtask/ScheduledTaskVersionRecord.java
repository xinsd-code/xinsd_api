package com.xinsd.apiforge.module.scheduledtask;

public class ScheduledTaskVersionRecord {
  private Long id;
  private String taskId;
  private Integer version;
  private String config;
  private String comment;
  private String createdAt;

  public Long getId() { return id; }
  public void setId(Long id) { this.id = id; }
  public String getTaskId() { return taskId; }
  public void setTaskId(String taskId) { this.taskId = taskId; }
  public Integer getVersion() { return version; }
  public void setVersion(Integer version) { this.version = version; }
  public String getConfig() { return config; }
  public void setConfig(String config) { this.config = config; }
  public String getComment() { return comment; }
  public void setComment(String comment) { this.comment = comment; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}

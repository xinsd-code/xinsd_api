package com.xinsd.apiforge.module.project;

public class ProjectAppApiRecord {
  private String id;
  private String projectAppId;
  private String officialApiId;
  private Integer qps;
  private Integer qpm;
  private Integer dailyLimit;
  private Integer concurrentLimit;
  private String createdAt;
  private String updatedAt;

  public String getId() { return id; }
  public void setId(String id) { this.id = id; }
  public String getProjectAppId() { return projectAppId; }
  public void setProjectAppId(String projectAppId) { this.projectAppId = projectAppId; }
  public String getOfficialApiId() { return officialApiId; }
  public void setOfficialApiId(String officialApiId) { this.officialApiId = officialApiId; }
  public Integer getQps() { return qps; }
  public void setQps(Integer qps) { this.qps = qps; }
  public Integer getQpm() { return qpm; }
  public void setQpm(Integer qpm) { this.qpm = qpm; }
  public Integer getDailyLimit() { return dailyLimit; }
  public void setDailyLimit(Integer value) { dailyLimit = value; }
  public Integer getConcurrentLimit() { return concurrentLimit; }
  public void setConcurrentLimit(Integer value) { concurrentLimit = value; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
  public String getUpdatedAt() { return updatedAt; }
  public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}

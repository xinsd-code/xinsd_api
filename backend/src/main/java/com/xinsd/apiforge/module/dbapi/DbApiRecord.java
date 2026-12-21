package com.xinsd.apiforge.module.dbapi;

public class DbApiRecord {
  private String id;
  private String name;
  private String apiGroup;
  private String description;
  private String method;
  private String path;
  private String customParams;
  private String databaseInstanceId;
  private String sqlTemplate;
  private String paramBindings;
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
  public String getDatabaseInstanceId() { return databaseInstanceId; }
  public void setDatabaseInstanceId(String databaseInstanceId) { this.databaseInstanceId = databaseInstanceId; }
  public String getSqlTemplate() { return sqlTemplate; }
  public void setSqlTemplate(String sqlTemplate) { this.sqlTemplate = sqlTemplate; }
  public String getParamBindings() { return paramBindings; }
  public void setParamBindings(String paramBindings) { this.paramBindings = paramBindings; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
  public String getUpdatedAt() { return updatedAt; }
  public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}

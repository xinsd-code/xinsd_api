package com.xinsd.apiforge.module.aimodel;

public class AiModelRecord {
  private String id;
  private String name;
  private String modelType;
  private String baseUrl;
  private String authType;
  private String authToken;
  private String authHeaderName;
  private String modelIds;
  private String defaultModelId;
  private Integer isDefault;
  private String createdAt;
  private String updatedAt;

  public String getId() { return id; }
  public void setId(String id) { this.id = id; }
  public String getName() { return name; }
  public void setName(String name) { this.name = name; }
  public String getModelType() { return modelType; }
  public void setModelType(String modelType) { this.modelType = modelType; }
  public String getBaseUrl() { return baseUrl; }
  public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }
  public String getAuthType() { return authType; }
  public void setAuthType(String authType) { this.authType = authType; }
  public String getAuthToken() { return authToken; }
  public void setAuthToken(String authToken) { this.authToken = authToken; }
  public String getAuthHeaderName() { return authHeaderName; }
  public void setAuthHeaderName(String authHeaderName) { this.authHeaderName = authHeaderName; }
  public String getModelIds() { return modelIds; }
  public void setModelIds(String modelIds) { this.modelIds = modelIds; }
  public String getDefaultModelId() { return defaultModelId; }
  public void setDefaultModelId(String defaultModelId) { this.defaultModelId = defaultModelId; }
  public Integer getIsDefault() { return isDefault; }
  public void setIsDefault(Integer isDefault) { this.isDefault = isDefault; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
  public String getUpdatedAt() { return updatedAt; }
  public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}

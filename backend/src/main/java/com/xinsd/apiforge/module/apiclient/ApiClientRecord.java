package com.xinsd.apiforge.module.apiclient;

public class ApiClientRecord {
  private String agentMockId;
  public String getAgentMockId() { return agentMockId; }
  public void setAgentMockId(String id) { this.agentMockId = id; }
  private String id;
  private String name;
  private String url;
  private String method;
  private String description;
  private String requestHeaders;
  private String requestParams;
  private String requestBody;
  private String sample;
  private String apiGroup;
  private String createdAt;
  private String updatedAt;

  public String getId() { return id; }
  public void setId(String id) { this.id = id; }
  public String getName() { return name; }
  public void setName(String name) { this.name = name; }
  public String getUrl() { return url; }
  public void setUrl(String url) { this.url = url; }
  public String getMethod() { return method; }
  public void setMethod(String method) { this.method = method; }
  public String getDescription() { return description; }
  public void setDescription(String description) { this.description = description; }
  public String getRequestHeaders() { return requestHeaders; }
  public void setRequestHeaders(String requestHeaders) { this.requestHeaders = requestHeaders; }
  public String getRequestParams() { return requestParams; }
  public void setRequestParams(String requestParams) { this.requestParams = requestParams; }
  public String getSample() { return sample; }
  public void setSample(String sample) { this.sample = sample; }
  public String getRequestBody() { return requestBody; }
  public void setRequestBody(String requestBody) { this.requestBody = requestBody; }
  public String getApiGroup() { return apiGroup; }
  public void setApiGroup(String apiGroup) { this.apiGroup = apiGroup; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
  public String getUpdatedAt() { return updatedAt; }
  public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}

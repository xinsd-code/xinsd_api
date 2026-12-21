package com.xinsd.apiforge.module.mock;

public class MockRecord {
  private String id;
  private String name;
  private String path;
  private String method;
  private String description;
  private Integer enabled;
  private String requestHeaders;
  private String requestParams;
  private String requestBody;
  private Integer responseStatus;
  private String responseHeaders;
  private String responseBody;
  private Integer responseDelay;
  private Integer isStream;
  private String streamConfig;
  private String scenarios;
  private String apiGroup;
  private String createdAt;
  private String updatedAt;

  public String getId() { return id; }
  public void setId(String id) { this.id = id; }
  public String getName() { return name; }
  public void setName(String name) { this.name = name; }
  public String getPath() { return path; }
  public void setPath(String path) { this.path = path; }
  public String getMethod() { return method; }
  public void setMethod(String method) { this.method = method; }
  public String getDescription() { return description; }
  public void setDescription(String description) { this.description = description; }
  public Integer getEnabled() { return enabled; }
  public void setEnabled(Integer enabled) { this.enabled = enabled; }
  public String getRequestHeaders() { return requestHeaders; }
  public void setRequestHeaders(String requestHeaders) { this.requestHeaders = requestHeaders; }
  public String getRequestParams() { return requestParams; }
  public void setRequestParams(String requestParams) { this.requestParams = requestParams; }
  public String getRequestBody() { return requestBody; }
  public void setRequestBody(String requestBody) { this.requestBody = requestBody; }
  public Integer getResponseStatus() { return responseStatus; }
  public void setResponseStatus(Integer responseStatus) { this.responseStatus = responseStatus; }
  public String getResponseHeaders() { return responseHeaders; }
  public void setResponseHeaders(String responseHeaders) { this.responseHeaders = responseHeaders; }
  public String getResponseBody() { return responseBody; }
  public void setResponseBody(String responseBody) { this.responseBody = responseBody; }
  public Integer getResponseDelay() { return responseDelay; }
  public void setResponseDelay(Integer responseDelay) { this.responseDelay = responseDelay; }
  public Integer getIsStream() { return isStream; }
  public void setIsStream(Integer isStream) { this.isStream = isStream; }
  public String getStreamConfig() { return streamConfig; }
  public void setStreamConfig(String streamConfig) { this.streamConfig = streamConfig; }
  public String getScenarios() { return scenarios; }
  public void setScenarios(String scenarios) { this.scenarios = scenarios; }
  public String getApiGroup() { return apiGroup; }
  public void setApiGroup(String apiGroup) { this.apiGroup = apiGroup; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
  public String getUpdatedAt() { return updatedAt; }
  public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}

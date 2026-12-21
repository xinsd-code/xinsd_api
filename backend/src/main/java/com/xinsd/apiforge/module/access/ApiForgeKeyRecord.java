package com.xinsd.apiforge.module.access;

public class ApiForgeKeyRecord {
  private String id;
  private String token;
  private String apiKind;
  private String apiId;
  private String method;
  private String path;
  private String expiresAt;
  private String createdAt;

  public String getId() { return id; }
  public void setId(String id) { this.id = id; }
  public String getToken() { return token; }
  public void setToken(String token) { this.token = token; }
  public String getApiKind() { return apiKind; }
  public void setApiKind(String apiKind) { this.apiKind = apiKind; }
  public String getApiId() { return apiId; }
  public void setApiId(String apiId) { this.apiId = apiId; }
  public String getMethod() { return method; }
  public void setMethod(String method) { this.method = method; }
  public String getPath() { return path; }
  public void setPath(String path) { this.path = path; }
  public String getExpiresAt() { return expiresAt; }
  public void setExpiresAt(String expiresAt) { this.expiresAt = expiresAt; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}

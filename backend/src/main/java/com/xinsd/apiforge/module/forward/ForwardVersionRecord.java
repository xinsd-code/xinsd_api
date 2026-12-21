package com.xinsd.apiforge.module.forward;

public class ForwardVersionRecord {
  private Long id;
  private String forwardId;
  private Integer version;
  private String config;
  private String comment;
  private String createdAt;

  public Long getId() { return id; }
  public void setId(Long id) { this.id = id; }
  public String getForwardId() { return forwardId; }
  public void setForwardId(String forwardId) { this.forwardId = forwardId; }
  public Integer getVersion() { return version; }
  public void setVersion(Integer version) { this.version = version; }
  public String getConfig() { return config; }
  public void setConfig(String config) { this.config = config; }
  public String getComment() { return comment; }
  public void setComment(String comment) { this.comment = comment; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}

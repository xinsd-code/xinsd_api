package com.xinsd.apiforge.module.official;

public class OfficialApiVersionRecord {
  private Long id;
  private String officialApiId;
  private Integer version;
  private String config;
  private String comment;
  private String createdAt;

  public Long getId() { return id; }
  public void setId(Long id) { this.id = id; }
  public String getOfficialApiId() { return officialApiId; }
  public void setOfficialApiId(String officialApiId) { this.officialApiId = officialApiId; }
  public Integer getVersion() { return version; }
  public void setVersion(Integer version) { this.version = version; }
  public String getConfig() { return config; }
  public void setConfig(String config) { this.config = config; }
  public String getComment() { return comment; }
  public void setComment(String comment) { this.comment = comment; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}

package com.xinsd.apiforge.module.nl2data;

public class Nl2DataHistoryRecord {
  private String id;
  private String timestamp;
  private String question;
  private String title;
  private String trigger;
  private String sql;
  private String summary;
  private String datasource;
  private String engine;
  private String columnsJson;
  private String rowsJson;
  private String prompt;
  private Boolean isReference;
  private String createdAt;
  private String updatedAt;

  public String getId() { return id; }
  public void setId(String id) { this.id = id; }
  public String getTimestamp() { return timestamp; }
  public void setTimestamp(String timestamp) { this.timestamp = timestamp; }
  public String getQuestion() { return question; }
  public void setQuestion(String question) { this.question = question; }
  public String getTitle() { return title; }
  public void setTitle(String title) { this.title = title; }
  public String getTrigger() { return trigger; }
  public void setTrigger(String trigger) { this.trigger = trigger; }
  public String getSql() { return sql; }
  public void setSql(String sql) { this.sql = sql; }
  public String getSummary() { return summary; }
  public void setSummary(String summary) { this.summary = summary; }
  public String getDatasource() { return datasource; }
  public void setDatasource(String datasource) { this.datasource = datasource; }
  public String getEngine() { return engine; }
  public void setEngine(String engine) { this.engine = engine; }
  public String getColumnsJson() { return columnsJson; }
  public void setColumnsJson(String columnsJson) { this.columnsJson = columnsJson; }
  public String getRowsJson() { return rowsJson; }
  public void setRowsJson(String rowsJson) { this.rowsJson = rowsJson; }
  public String getPrompt() { return prompt; }
  public void setPrompt(String prompt) { this.prompt = prompt; }
  public Boolean getIsReference() { return isReference; }
  public void setIsReference(Boolean isReference) { this.isReference = isReference; }
  public String getCreatedAt() { return createdAt; }
  public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
  public String getUpdatedAt() { return updatedAt; }
  public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}

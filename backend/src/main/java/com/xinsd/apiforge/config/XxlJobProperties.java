package com.xinsd.apiforge.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.xxl")
public class XxlJobProperties {
  private String adminAddresses = "";
  private String consoleUrl = "";
  private String accessToken = "";
  private String username = "";
  private String password = "";
  private String appname = "apiforge-executor";
  /** 显式注册地址（如 http://公网IP:9999/）；留空则自动探测本机 IP（VPN/TUN 环境下可能探测到不可路由地址） */
  private String address = "";
  private int port = 9999;
  private String logPath = "logs/xxl-job";
  private int logRetentionDays = 30;

  public String getAdminAddresses() { return adminAddresses; }
  public void setAdminAddresses(String adminAddresses) { this.adminAddresses = adminAddresses; }
  public String getConsoleUrl() { return consoleUrl; }
  public void setConsoleUrl(String consoleUrl) { this.consoleUrl = consoleUrl; }

  public String consoleUrl() {
    String raw = consoleUrl == null ? "" : consoleUrl.trim();
    if (!raw.matches("https?://\\S+")) return "";
    return raw;
  }
  public String getAccessToken() { return accessToken; }
  public void setAccessToken(String accessToken) { this.accessToken = accessToken; }
  public String getUsername() { return username; }
  public void setUsername(String username) { this.username = username; }
  public String getPassword() { return password; }
  public void setPassword(String password) { this.password = password; }
  public String getAppname() { return appname; }
  public void setAppname(String appname) { this.appname = appname; }
  public String getAddress() { return address; }
  public void setAddress(String address) { this.address = address; }
  public int getPort() { return port; }
  public void setPort(int port) { this.port = port; }
  public String getLogPath() { return logPath; }
  public void setLogPath(String logPath) { this.logPath = logPath; }
  public int getLogRetentionDays() { return logRetentionDays; }
  public void setLogRetentionDays(int logRetentionDays) { this.logRetentionDays = logRetentionDays; }
}

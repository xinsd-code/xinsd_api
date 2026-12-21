package com.xinsd.apiforge.config;

import com.xinsd.apiforge.module.auth.AdminCredentials;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.web.server.WebServerFactoryCustomizer;
import org.springframework.boot.web.servlet.server.ConfigurableServletWebServerFactory;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import java.net.InetAddress;

/**
 * 管理平台未设置口令时只监听回环地址。正式接口调用服务是另一个进程，不走这条限制。
 */
@Component
@Order(Ordered.LOWEST_PRECEDENCE)
@ConditionalOnProperty(name = "spring.application.name", havingValue = "apiforge-backend")
public class AdminBindGuard implements WebServerFactoryCustomizer<ConfigurableServletWebServerFactory> {
  private static final Logger LOG = LoggerFactory.getLogger(AdminBindGuard.class);

  private final AdminCredentials credentials;
  private final String configuredAddress;

  public AdminBindGuard(
      AdminCredentials credentials,
      @Value("${server.address:}") String configuredAddress
  ) {
    this.credentials = credentials;
    this.configuredAddress = configuredAddress == null ? "" : configuredAddress.trim();
  }

  @Override
  public void customize(ConfigurableServletWebServerFactory factory) {
    switch (decide(credentials.enabled(), configuredAddress)) {
      case LOOPBACK -> {
        LOG.warn("未配置管理口令，管理端口只监听 127.0.0.1");
        factory.setAddress(InetAddress.getLoopbackAddress());
      }
      case REJECT -> throw new IllegalStateException(
          "未配置管理口令，拒绝监听 " + configuredAddress + "。请设置口令，或只绑定 127.0.0.1 / ::1");
      case UNCHANGED -> {
        // 已设置口令，或显式绑定了回环地址
      }
    }
  }

  static Decision decide(boolean authenticated, String address) {
    if (authenticated) {
      return Decision.UNCHANGED;
    }
    if (address == null || address.isBlank()) {
      return Decision.LOOPBACK;
    }
    if (isLoopback(address)) {
      return Decision.UNCHANGED;
    }
    return Decision.REJECT;
  }

  private static boolean isLoopback(String address) {
    if ("localhost".equalsIgnoreCase(address)) {
      return true;
    }
    try {
      return InetAddress.getByName(address).isLoopbackAddress();
    } catch (Exception e) {
      return false;
    }
  }

  enum Decision {
    UNCHANGED,
    LOOPBACK,
    REJECT
  }
}

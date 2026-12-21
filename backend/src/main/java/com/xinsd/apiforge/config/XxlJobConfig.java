package com.xinsd.apiforge.config;

import com.xxl.job.core.executor.impl.XxlJobSpringExecutor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties(XxlJobProperties.class)
public class XxlJobConfig {
  @Bean
  @ConditionalOnExpression("T(org.springframework.util.StringUtils).hasText('${app.xxl.admin-addresses:}')")
  public XxlJobSpringExecutor xxlJobExecutor(XxlJobProperties properties) {
    XxlJobSpringExecutor executor = new XxlJobSpringExecutor();
    executor.setAdminAddresses(properties.getAdminAddresses());
    executor.setAppname(properties.getAppname());
    executor.setPort(properties.getPort());
    executor.setAccessToken(properties.getAccessToken());
    executor.setLogPath(properties.getLogPath());
    executor.setLogRetentionDays(properties.getLogRetentionDays());
    if (properties.getAddress() != null && !properties.getAddress().isBlank()) {
      // VPN/TUN 环境下自动探测可能拿到不可路由地址（如 198.18.0.1），允许显式指定注册地址
      executor.setAddress(properties.getAddress().trim());
    }
    return executor;
  }
}

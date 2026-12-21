package com.xinsd.apiforge.config;

import com.xinsd.apiforge.module.audit.AuditInterceptor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.Arrays;

@Configuration
public class WebConfig implements WebMvcConfigurer {
  private final String[] origins;
  private final AuditInterceptor auditInterceptor;

  public WebConfig(@Value("${app.cors.allowed-origins}") String origins, AuditInterceptor auditInterceptor) {
    this.origins = Arrays.stream(origins.split(","))
        .map(String::trim)
        .filter(item -> !item.isEmpty())
        .toArray(String[]::new);
    this.auditInterceptor = auditInterceptor;
  }

  @Override
  public void addCorsMappings(CorsRegistry registry) {
    registry.addMapping("/**")
        .allowedOrigins(origins)
        .allowedMethods("*")
        .allowedHeaders("*")
        .allowCredentials(true);
  }

  @Override
  public void addInterceptors(InterceptorRegistry registry) {
    registry.addInterceptor(auditInterceptor).addPathPatterns("/api/**");
  }
}

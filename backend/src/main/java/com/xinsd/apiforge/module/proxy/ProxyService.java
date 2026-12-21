package com.xinsd.apiforge.module.proxy;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import com.xinsd.apiforge.integration.OutboundHttpClient;
import com.xinsd.apiforge.module.proxy.dto.ProxyFailure;
import com.xinsd.apiforge.module.proxy.dto.ProxyRequest;
import com.xinsd.apiforge.module.proxy.dto.ProxySuccess;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

@Service
public class ProxyService {
  private final OutboundHttpClient outboundHttpClient;

  public ProxyService(OutboundHttpClient outboundHttpClient) {
    this.outboundHttpClient = outboundHttpClient;
  }

  public Object proxy(ProxyRequest body, HttpServletRequest request) {
    long started = System.currentTimeMillis();
    String url = Values.trim(body.url(), "");
    String method = Values.upper(body.method(), "");
    if (url.isBlank() || method.isBlank()) {
      throw ApiException.badRequest("url and method are required");
    }
    url = rewriteSelfOriginToLoopback(url, request);
    Map<String, String> headers = new LinkedHashMap<>();
    if (body.headers() != null) {
      body.headers().forEach((key, value) -> {
        if (key != null && value != null) {
          headers.put(key, String.valueOf(value));
        }
      });
    }
    String requestBody = body.requestBody() == null ? null : String.valueOf(body.requestBody());
    try {
      // 平台内试运行：目标是本平台运行时端点时带内部调用令牌，不需要 api-forge-key
      HttpResponse<byte[]> response = outboundHttpClient.sendTrial(method, url, headers, requestBody);
      String text = response.body() == null ? "" : new String(response.body(), StandardCharsets.UTF_8);
      String contentType = response.headers().firstValue("content-type").orElse("");
      Object data = contentType.contains("application/json") ? Jsons.parse(text) : text;
      return new ProxySuccess(response.statusCode(), "", outboundHttpClient.headerMap(response), data, System.currentTimeMillis() - started);
    } catch (ApiException e) {
      throw e;
    } catch (Exception e) {
      return new ProxyFailure(e.getMessage() == null ? "Failed to proxy request" : e.getMessage(), 500, System.currentTimeMillis() - started);
    }
  }

  /**
   * 浏览器地址栏 origin(公网 IP/域名)指向本平台时,试运行目标与请求 Host 同主机。
   * rewriteOwnRuntime 只认 loopback 与 publicBaseUrl 的主机名,识别不了公网地址,会把请求
   * 当外部转发而撞上 api-forge-key 网关;此处把同主机目标改写为 localhost 使其命中
   * loopback 白名单,走 sendToSelf 免 key。forward-headers-strategy=framework 已把
   * 反代头(X-Forwarded-Host)合并进 getServerName()。
   */
  private String rewriteSelfOriginToLoopback(String rawUrl, HttpServletRequest request) {
    URI uri;
    try {
      uri = URI.create(rawUrl);
    } catch (Exception e) {
      return rawUrl;
    }
    String targetHost = uri.getHost();
    if (targetHost == null || targetHost.isBlank() || request == null) {
      return rawUrl;
    }
    String requestHost = request.getServerName();
    if (requestHost == null || requestHost.isBlank() || !requestHost.equalsIgnoreCase(targetHost)) {
      return rawUrl;
    }
    try {
      return new URI(uri.getScheme() == null ? "http" : uri.getScheme(), null, "localhost",
          uri.getPort(), uri.getRawPath(), uri.getRawQuery(), null).toString();
    } catch (Exception e) {
      return rawUrl;
    }
  }
}

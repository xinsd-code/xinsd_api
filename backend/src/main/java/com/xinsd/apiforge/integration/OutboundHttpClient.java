package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.UpstreamException;
import com.xinsd.apiforge.security.InternalCallToken;
import com.xinsd.apiforge.security.SsrfGuard;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpHeaders;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

@Component
public class OutboundHttpClient {
  private static final Set<String> CREDENTIAL_HEADERS = Set.of("authorization", "proxy-authorization", "cookie");
  private final HttpClient client;
  private final SsrfGuard ssrfGuard;
  private final long maxResponseBytes;
  private final Duration connectTimeout;
  private final Duration readTimeout;
  private final int maxRedirects;
  private final String publicBaseUrl;
  private final InternalCallToken internalCallToken;

  public OutboundHttpClient(
      SsrfGuard ssrfGuard,
      InternalCallToken internalCallToken,
      @Value("${app.http.connect-timeout-ms}") long connectTimeoutMs,
      @Value("${app.http.read-timeout-ms}") long readTimeoutMs,
      @Value("${app.http.max-response-bytes}") long maxResponseBytes,
      @Value("${app.http.max-redirects:3}") int maxRedirects,
      @Value("${app.public-base-url}") String publicBaseUrl
  ) {
    this.ssrfGuard = ssrfGuard;
    this.internalCallToken = internalCallToken;
    this.publicBaseUrl = publicBaseUrl;
    this.maxResponseBytes = maxResponseBytes;
    this.maxRedirects = maxRedirects;
    this.connectTimeout = Duration.ofMillis(connectTimeoutMs);
    this.readTimeout = Duration.ofMillis(readTimeoutMs);
    this.client = HttpClient.newBuilder()
        .connectTimeout(this.connectTimeout)
        .followRedirects(HttpClient.Redirect.NEVER)
        .build();
  }

  public HttpResponse<byte[]> send(String method, String url, Map<String, String> headers, String body) {
    String ownRuntime = rewriteOwnRuntime(url);
    if (ownRuntime != null) {
      return send(method, ownRuntime, headers, body, 0, true, readTimeout);
    }
    return send(method, url, headers, body, 0, false, readTimeout);
  }

  /** 指定读超时的出站请求（LLM 等慢调用使用）；redirect/SSRF 语义与普通 send 一致 */
  public HttpResponse<byte[]> send(String method, String url, Map<String, String> headers, String body, Duration readTimeoutOverride) {
    String ownRuntime = rewriteOwnRuntime(url);
    if (ownRuntime != null) {
      return send(method, ownRuntime, headers, body, 0, true, readTimeoutOverride);
    }
    return send(method, url, headers, body, 0, false, readTimeoutOverride);
  }

  /** 平台内试运行：目标为本平台运行时端点（/mock、/db-api、/api-forward、/open）时带内部调用令牌，免 api-forge-key；其余与普通出站一致 */
  public HttpResponse<byte[]> sendTrial(String method, String url, Map<String, String> headers, String body) {
    String ownRuntime = rewriteOwnRuntime(url);
    if (ownRuntime != null) {
      return sendToSelf(method, ownRuntime, headers, body);
    }
    return send(method, url, headers, body);
  }

  /** Skips the SSRF check for the first hop only; redirects are still validated. Use only for URLs built from our own base URL. */
  public HttpResponse<byte[]> sendToSelf(String method, String url, Map<String, String> headers, String body) {
    Map<String, String> outbound = new LinkedHashMap<>();
    if (headers != null) {
      outbound.putAll(headers);
    }
    outbound.put(InternalCallToken.HEADER, internalCallToken.value());
    return send(method, url, outbound, body, 0, true, readTimeout);
  }

  private HttpResponse<byte[]> send(String method, String url, Map<String, String> headers, String body, int redirectCount, boolean trustedFirstHop, Duration effectiveReadTimeout) {
    SsrfGuard.Target target = trustedFirstHop && redirectCount == 0
        ? SsrfGuard.Target.trusted(URI.create(url))
        : ssrfGuard.open(url);
    URI uri = target.uri();
    try {
      HttpResponse<byte[]> response = target.address() == null
          ? sendTrusted(method, uri, headers, body, effectiveReadTimeout)
          : toLimited(PinnedHttp.exchange(method, uri, target.address(), headers, body, connectTimeout, effectiveReadTimeout, maxResponseBytes));
      String location = response.headers().firstValue("location").orElse(null);
      if (response.statusCode() >= 300 && response.statusCode() < 400 && location != null) {
        if (redirectCount >= maxRedirects) {
          throw ApiException.badRequest("出站请求重定向次数过多");
        }
        return send(method, uri.resolve(location).toString(), withoutCredentials(headers), body, redirectCount + 1, false, effectiveReadTimeout);
      }
      return response;
    } catch (ApiException e) {
      throw e;
    } catch (Exception e) {
      throw new UpstreamException(e.getMessage());
    }
  }

  /** 只用于本机 mock 这类已信任的第一跳。对外地址走 PinnedHttp，连接钉在校验时的 IP 上。 */
  private HttpResponse<byte[]> sendTrusted(String method, URI uri, Map<String, String> headers, String body, Duration effectiveReadTimeout) throws Exception {
    HttpRequest.Builder builder = HttpRequest.newBuilder(uri).timeout(effectiveReadTimeout);
    if (headers != null) {
      headers.forEach((key, value) -> {
        if (key != null && !key.isBlank() && value != null) {
          builder.header(key, value);
        }
      });
    }
    String verb = method == null ? "GET" : method.toUpperCase();
    if (body != null && !verb.equals("GET") && !verb.equals("HEAD")) {
      builder.method(verb, HttpRequest.BodyPublishers.ofString(body));
    } else {
      builder.method(verb, HttpRequest.BodyPublishers.noBody());
    }
    HttpRequest request = builder.build();
    HttpResponse<InputStream> response = client.send(request, HttpResponse.BodyHandlers.ofInputStream());
    byte[] bytes;
    try (InputStream input = response.body()) {
      bytes = readLimited(input);
    }
    return new LimitedResponse(response.statusCode(), request, response.headers(), bytes, response.uri());
  }

  private HttpResponse<byte[]> toLimited(PinnedHttp.Exchange exchange) {
    Map<String, java.util.List<String>> mapped = new LinkedHashMap<>();
    exchange.headers().forEach((key, value) -> mapped.put(key, java.util.List.of(value)));
    HttpHeaders headers = HttpHeaders.of(mapped, (name, value) -> true);
    HttpRequest request = HttpRequest.newBuilder(exchange.uri()).method("GET", HttpRequest.BodyPublishers.noBody()).build();
    return new LimitedResponse(exchange.status(), request, headers, exchange.body(), exchange.uri());
  }

  private byte[] readLimited(InputStream input) throws java.io.IOException {
    ByteArrayOutputStream buffer = new ByteArrayOutputStream();
    byte[] chunk = new byte[8192];
    long total = 0;
    int read;
    while ((read = input.read(chunk)) != -1) {
      total += read;
      if (total > maxResponseBytes) {
        throw ApiException.badRequest("出站响应超过大小限制");
      }
      buffer.write(chunk, 0, read);
    }
    return buffer.toByteArray();
  }

  private record LimitedResponse(int statusCode, HttpRequest request, HttpHeaders headers, byte[] body, URI uri)
      implements HttpResponse<byte[]> {
    @Override
    public Optional<HttpResponse<byte[]>> previousResponse() {
      return Optional.empty();
    }

    @Override
    public Optional<javax.net.ssl.SSLSession> sslSession() {
      return Optional.empty();
    }

    @Override
    public HttpClient.Version version() {
      return HttpClient.Version.HTTP_1_1;
    }
  }

  /** 重定向后的主机不再是调用方原本信任的目标，凭据头不能跟着过去。 */
  private static Map<String, String> withoutCredentials(Map<String, String> headers) {
    if (headers == null || headers.isEmpty()) {
      return headers;
    }
    Map<String, String> next = new LinkedHashMap<>();
    headers.forEach((key, value) -> {
      if (key != null
          && !CREDENTIAL_HEADERS.contains(key.toLowerCase(Locale.ROOT))
          && !InternalCallToken.HEADER.equalsIgnoreCase(key)) {
        next.put(key, value);
      }
    });
    return next;
  }

  /** 本机/主站域名下的平台运行时端点统一改写到 publicBaseUrl（运行时前缀与 ApiForgeKeyFilter 一致） */
  private String rewriteOwnRuntime(String rawUrl) {
    URI uri;
    try {
      uri = URI.create(rawUrl);
    } catch (Exception e) {
      return null;
    }
    String path = uri.getRawPath() == null ? "" : uri.getRawPath();
    if (!isOwnRuntimePath(path) || !isOwnHost(uri.getHost())) {
      return null;
    }
    String base = publicBaseUrl.replaceAll("/+$", "");
    String query = uri.getRawQuery();
    return base + path + (query == null || query.isEmpty() ? "" : "?" + query);
  }

  private static boolean isOwnRuntimePath(String path) {
    return path.equals("/mock") || path.startsWith("/mock/")
        || path.equals("/db-api") || path.startsWith("/db-api/")
        || path.equals("/api-forward") || path.startsWith("/api-forward/")
        || path.equals("/open") || path.startsWith("/open/");
  }

  private boolean isOwnHost(String host) {
    if (host == null || host.isBlank()) {
      return false;
    }
    String normalized = host.toLowerCase(Locale.ROOT);
    if ("localhost".equals(normalized) || "127.0.0.1".equals(normalized) || "::1".equals(normalized)) {
      return true;
    }
    try {
      String baseHost = URI.create(publicBaseUrl).getHost();
      return baseHost != null && baseHost.equalsIgnoreCase(host);
    } catch (Exception e) {
      return false;
    }
  }

  public Map<String, String> headerMap(HttpResponse<?> response) {
    Map<String, String> headers = new LinkedHashMap<>();
    response.headers().map().forEach((key, values) -> {
      if (!values.isEmpty()) {
        headers.put(key, values.get(0));
      }
    });
    return headers;
  }
}

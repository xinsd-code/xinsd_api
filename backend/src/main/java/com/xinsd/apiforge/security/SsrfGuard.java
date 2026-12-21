package com.xinsd.apiforge.security;

import com.xinsd.apiforge.common.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.util.Locale;
import java.util.Set;

@Component
public class SsrfGuard {
  private static final Set<String> BLOCKED_HOSTS = Set.of(
      "metadata.google.internal",
      "metadata.google.com",
      "169.254.169.254"
  );

  private final boolean allowPrivate;
  private final java.util.Set<String> allowedHosts;

  public SsrfGuard(@Value("${app.ssrf.allow-private:false}") boolean allowPrivate,
      @Value("${app.ssrf.allowed-hosts:}") String allowedHosts) {
    this.allowPrivate = allowPrivate;
    this.allowedHosts = java.util.Arrays.stream((allowedHosts == null ? "" : allowedHosts).split(","))
        .map(String::trim).filter(h -> !h.isEmpty()).collect(java.util.stream.Collectors.toSet());
  }

  /** 校验通过的目标。address 是实际要连接的 IP，后续请求必须钉在这个地址上，避免第二次 DNS 解析改道。 */
  public record Target(URI uri, InetAddress address) {
    public static Target trusted(URI uri) {
      return new Target(uri, null);
    }
  }

  public URI validate(String rawUrl) {
    return open(rawUrl).uri();
  }

  public Target open(String rawUrl) {
    URI uri;
    try {
      uri = URI.create(rawUrl);
    } catch (Exception e) {
      throw ApiException.badRequest("目标地址不合法");
    }
    String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
    if (!scheme.equals("http") && !scheme.equals("https")) {
      throw ApiException.badRequest("仅允许 http/https 出站请求");
    }
    String host = uri.getHost();
    if (host == null || host.isBlank()) {
      throw ApiException.badRequest("目标地址缺少 host");
    }
    String normalizedHost = host.toLowerCase(Locale.ROOT);
    // GAP-31：配置了目标白名单时非白名单主机一律拒绝（空=不限制，保持既有行为）
    if (!allowedHosts.isEmpty() && allowedHosts.stream().noneMatch(h -> normalizedHost.equals(h) || normalizedHost.endsWith("." + h))) {
      throw ApiException.badRequest("目标地址不在允许列表内");
    }
    if (BLOCKED_HOSTS.contains(normalizedHost) || normalizedHost.endsWith(".internal")) {
      throw ApiException.badRequest(blockedMessage(uri));
    }
    InetAddress[] addresses;
    try {
      addresses = InetAddress.getAllByName(host);
    } catch (UnknownHostException e) {
      throw ApiException.badRequest("无法解析目标地址");
    }
    if (addresses.length == 0) {
      throw ApiException.badRequest("无法解析目标地址");
    }
    for (InetAddress address : addresses) {
      if (isBlocked(unwrapMapped(address))) {
        throw ApiException.badRequest(blockedMessage(uri));
      }
    }
    return new Target(uri, unwrapMapped(addresses[0]));
  }

  /** 拦截原因带上 host:port，试运行结果能直接看到被拒绝的地址，不带上路径和查询以免把凭据打进错误信息 */
  private static String blockedMessage(URI uri) {
    String host = uri.getHost() == null ? "" : uri.getHost();
    int port = uri.getPort();
    return "目标地址被安全策略拦截（" + (port > 0 ? host + ":" + port : host) + "）";
  }

  /** ::ffff:a.b.c.d 先还原成 IPv4，再套用回环 / 链路本地 / 私网规则。 */
  static InetAddress unwrapMapped(InetAddress address) {
    if (!(address instanceof Inet6Address)) {
      return address;
    }
    byte[] bytes = address.getAddress();
    if (bytes.length != 16) {
      return address;
    }
    for (int i = 0; i < 10; i++) {
      if (bytes[i] != 0) {
        return address;
      }
    }
    if ((bytes[10] & 0xff) != 0xff || (bytes[11] & 0xff) != 0xff) {
      return address;
    }
    byte[] v4 = new byte[] {bytes[12], bytes[13], bytes[14], bytes[15]};
    try {
      return InetAddress.getByAddress(v4);
    } catch (UnknownHostException e) {
      return address;
    }
  }

  private boolean isBlocked(InetAddress address) {
    if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress() || address.isMulticastAddress()) {
      return true;
    }
    if (allowPrivate) {
      return false;
    }
    if (address.isSiteLocalAddress()) {
      return true;
    }
    byte[] bytes = address.getAddress();
    if (bytes.length == 4 || address instanceof Inet4Address) {
      int b0 = bytes[bytes.length - 4] & 0xff;
      int b1 = bytes[bytes.length - 3] & 0xff;
      // 10/8、172.16/12、192.168/16 已由 isSiteLocalAddress 覆盖，这里补齐 CGNAT 段（含云厂商 metadata 服务）
      return (b0 == 100 && b1 >= 64 && b1 <= 127) || b0 == 10 || (b0 == 172 && b1 >= 16 && b1 <= 31) || (b0 == 192 && b1 == 168);
    }
    // IPv6 唯一本地地址 fc00::/7（isSiteLocalAddress 只覆盖已废弃的 fec0::/10）
    return (bytes[0] & 0xfe) == 0xfc;
  }
}

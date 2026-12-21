package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.ApiException;

import javax.net.ssl.SNIHostName;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSocket;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/**
 * 连到已经校验过的 IP，TLS 仍按原始主机名做 SNI 和证书校验。
 * HttpClient 会自己再解析一次 DNS，钉不住地址。
 */
final class PinnedHttp {
  private PinnedHttp() {}

  static Exchange exchange(
      String method,
      URI uri,
      InetAddress address,
      Map<String, String> headers,
      String body,
      Duration connectTimeout,
      Duration readTimeout,
      long maxResponseBytes
  ) {
    String verb = method == null || method.isBlank() ? "GET" : method.toUpperCase(Locale.ROOT);
    if (!verb.chars().allMatch(Character::isLetter)) {
      throw ApiException.badRequest("请求方法不合法");
    }
    int port = uri.getPort() > 0 ? uri.getPort() : ("https".equalsIgnoreCase(uri.getScheme()) ? 443 : 80);
    boolean https = "https".equalsIgnoreCase(uri.getScheme());
    int connectMs = (int) Math.min(Integer.MAX_VALUE, Math.max(1, connectTimeout.toMillis()));
    int readMs = (int) Math.min(Integer.MAX_VALUE, Math.max(1, readTimeout.toMillis()));
    Socket socket = new Socket();
    Socket active = socket;
    try {
      socket.connect(new InetSocketAddress(address, port), connectMs);
      socket.setSoTimeout(readMs);
      if (https) {
        active = tls(socket, uri.getHost(), port);
      }
      OutputStream out = active.getOutputStream();
      writeRequest(out, verb, uri, headers, body);
      BufferedInputStream in = new BufferedInputStream(active.getInputStream());
      return readResponse(in, verb, uri, maxResponseBytes);
    } catch (ApiException e) {
      throw e;
    } catch (Exception e) {
      throw new com.xinsd.apiforge.common.UpstreamException(e.getMessage());
    } finally {
      try {
        active.close();
      } catch (IOException ignored) {
        // 关闭失败不影响已经读到的响应
      }
    }
  }

  static SSLSocket tls(Socket socket, String host, int port) throws Exception {
    String name = host == null ? "" : java.net.IDN.toASCII(host);
    SSLContext context = SSLContext.getInstance("TLS");
    context.init(null, null, null);
    SSLSocket ssl = (SSLSocket) context.getSocketFactory().createSocket(socket, name, port, true);
    SSLParameters params = ssl.getSSLParameters();
    params.setEndpointIdentificationAlgorithm("HTTPS");
    if (!name.isBlank() && !isIpLiteral(name)) {
      params.setServerNames(java.util.List.of(new SNIHostName(name)));
    }
    ssl.setSSLParameters(params);
    ssl.startHandshake();
    return ssl;
  }

  private static boolean isIpLiteral(String host) {
    return host.indexOf(':') >= 0 || host.chars().allMatch(ch -> Character.isDigit(ch) || ch == '.');
  }

  private static void writeRequest(OutputStream out, String verb, URI uri, Map<String, String> headers, String body) throws IOException {
    String path = uri.getRawPath() == null || uri.getRawPath().isEmpty() ? "/" : uri.getRawPath();
    String query = uri.getRawQuery();
    String target = query == null || query.isEmpty() ? path : path + "?" + query;
    boolean withBody = body != null && !verb.equals("GET") && !verb.equals("HEAD");
    byte[] payload = withBody ? body.getBytes(StandardCharsets.UTF_8) : null;
    boolean hasHost = false;
    boolean hasLength = false;
    StringBuilder head = new StringBuilder();
    head.append(verb).append(' ').append(target).append(" HTTP/1.1\r\n");
    if (headers != null) {
      for (Map.Entry<String, String> entry : headers.entrySet()) {
        if (entry.getKey() == null || entry.getKey().isBlank() || entry.getValue() == null) {
          continue;
        }
        rejectHeader(entry.getKey());
        rejectHeader(entry.getValue());
        if ("host".equalsIgnoreCase(entry.getKey())) {
          hasHost = true;
        }
        if ("content-length".equalsIgnoreCase(entry.getKey())) {
          hasLength = true;
        }
        head.append(entry.getKey()).append(": ").append(entry.getValue()).append("\r\n");
      }
    }
    if (!hasHost) {
      head.append("Host: ").append(hostHeader(uri)).append("\r\n");
    }
    if (payload != null && !hasLength) {
      head.append("Content-Length: ").append(payload.length).append("\r\n");
    }
    head.append("Connection: close\r\n\r\n");
    out.write(head.toString().getBytes(StandardCharsets.ISO_8859_1));
    if (payload != null) {
      out.write(payload);
    }
    out.flush();
  }

  private static void rejectHeader(String value) {
    if (value.indexOf('\r') >= 0 || value.indexOf('\n') >= 0) {
      throw ApiException.badRequest("请求头包含非法字符");
    }
    for (int i = 0; i < value.length(); i++) {
      if (value.charAt(i) > 255) {
        throw ApiException.badRequest("请求头包含非法字符");
      }
    }
  }

  private static String hostHeader(URI uri) {
    String host = uri.getHost() == null ? "" : uri.getHost();
    String rendered = host.indexOf(':') >= 0 ? "[" + host + "]" : host;
    int port = uri.getPort();
    int defaultPort = "https".equalsIgnoreCase(uri.getScheme()) ? 443 : 80;
    if (port > 0 && port != defaultPort) {
      return rendered + ":" + port;
    }
    return rendered;
  }

  private static Exchange readResponse(BufferedInputStream in, String method, URI uri, long maxResponseBytes) throws IOException {
    int status = 0;
    Map<String, String> headers = Map.of();
    for (int i = 0; i < 4; i++) {
      String statusLine = readLine(in);
      if (statusLine.isBlank()) {
        statusLine = readLine(in);
      }
      status = statusCode(statusLine);
      headers = readHeaders(in);
      if (status < 100 || status >= 200) {
        break;
      }
    }
    byte[] body = readBody(in, status, method, headers, maxResponseBytes);
    return new Exchange(status, headers, body, uri);
  }

  private static int statusCode(String statusLine) {
    String[] parts = statusLine.split(" ", 3);
    if (parts.length < 2) {
      throw ApiException.badRequest("出站响应无法解析");
    }
    try {
      return Integer.parseInt(parts[1]);
    } catch (NumberFormatException e) {
      throw ApiException.badRequest("出站响应无法解析");
    }
  }

  private static Map<String, String> readHeaders(BufferedInputStream in) throws IOException {
    Map<String, String> headers = new LinkedHashMap<>();
    while (true) {
      String line = readLine(in);
      if (line.isEmpty()) {
        return headers;
      }
      int colon = line.indexOf(':');
      if (colon <= 0) {
        continue;
      }
      String name = line.substring(0, colon).trim();
      String value = line.substring(colon + 1).trim();
      headers.putIfAbsent(name, value);
    }
  }

  private static byte[] readBody(BufferedInputStream in, int status, String method, Map<String, String> headers, long max) throws IOException {
    if ("HEAD".equals(method) || status < 200 || status == 204 || status == 304) {
      return new byte[0];
    }
    String encoding = header(headers, "transfer-encoding");
    if (encoding != null && encoding.toLowerCase(Locale.ROOT).contains("chunked")) {
      return readChunked(in, max);
    }
    String length = header(headers, "content-length");
    if (length != null) {
      long size;
      try {
        size = Long.parseLong(length.trim());
      } catch (NumberFormatException e) {
        throw ApiException.badRequest("出站响应无法解析");
      }
      if (size < 0 || size > max) {
        throw ApiException.badRequest("出站响应超过大小限制");
      }
      return readFully(in, (int) size, max);
    }
    return readUntilEof(in, max);
  }

  private static byte[] readChunked(BufferedInputStream in, long max) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    while (true) {
      String line = readLine(in);
      int semi = line.indexOf(';');
      String hex = (semi >= 0 ? line.substring(0, semi) : line).trim();
      int size;
      try {
        size = Integer.parseInt(hex, 16);
      } catch (NumberFormatException e) {
        throw ApiException.badRequest("出站响应无法解析");
      }
      if (size == 0) {
        while (!readLine(in).isEmpty()) {
          // 丢掉 trailer
        }
        return out.toByteArray();
      }
      if (size < 0 || out.size() + (long) size > max) {
        throw ApiException.badRequest("出站响应超过大小限制");
      }
      out.write(readFully(in, size, max));
      readLine(in);
    }
  }

  private static byte[] readUntilEof(InputStream in, long max) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    byte[] chunk = new byte[8192];
    int read;
    while ((read = in.read(chunk)) != -1) {
      if (out.size() + (long) read > max) {
        throw ApiException.badRequest("出站响应超过大小限制");
      }
      out.write(chunk, 0, read);
    }
    return out.toByteArray();
  }

  private static byte[] readFully(InputStream in, int size, long max) throws IOException {
    if (size > max) {
      throw ApiException.badRequest("出站响应超过大小限制");
    }
    byte[] buf = new byte[size];
    int offset = 0;
    while (offset < size) {
      int read = in.read(buf, offset, size - offset);
      if (read < 0) {
        throw ApiException.badRequest("出站响应在读满声明长度前结束");
      }
      offset += read;
    }
    return buf;
  }

  private static String readLine(InputStream in) throws IOException {
    ByteArrayOutputStream buf = new ByteArrayOutputStream();
    while (true) {
      int b = in.read();
      if (b < 0 || b == '\n') {
        break;
      }
      if (b != '\r') {
        if (buf.size() >= 8192) {
          throw ApiException.badRequest("出站响应头过长");
        }
        buf.write(b);
      }
    }
    return buf.toString(StandardCharsets.ISO_8859_1);
  }

  private static String header(Map<String, String> headers, String name) {
    for (Map.Entry<String, String> entry : headers.entrySet()) {
      if (name.equalsIgnoreCase(entry.getKey())) {
        return entry.getValue();
      }
    }
    return null;
  }

  record Exchange(int status, Map<String, String> headers, byte[] body, URI uri) {}
}

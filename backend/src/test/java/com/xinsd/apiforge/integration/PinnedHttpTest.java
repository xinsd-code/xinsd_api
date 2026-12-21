package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.ApiException;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PinnedHttpTest {
  @Test
  void connectsToThePinnedAddressAndKeepsTheOriginalHost() throws Exception {
    try (ServerSocket server = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
      int port = server.getLocalPort();
      ExecutorService pool = Executors.newSingleThreadExecutor();
      pool.submit(() -> {
        try (Socket socket = server.accept()) {
          InputStream in = socket.getInputStream();
          String head = readHead(in);
          assertTrue(head.startsWith("GET /health?x=1 HTTP/1.1"));
          assertTrue(head.contains("Host: example.com:" + port));
          byte[] response = "HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok".getBytes(StandardCharsets.US_ASCII);
          socket.getOutputStream().write(response);
          socket.getOutputStream().flush();
        } catch (Exception e) {
          throw new RuntimeException(e);
        }
      });
      PinnedHttp.Exchange exchange = PinnedHttp.exchange(
          "GET",
          URI.create("http://example.com:" + port + "/health?x=1"),
          InetAddress.getByName("127.0.0.1"),
          java.util.Map.of(),
          null,
          Duration.ofSeconds(2),
          Duration.ofSeconds(2),
          1024
      );
      assertEquals(200, exchange.status());
      assertEquals("ok", new String(exchange.body(), StandardCharsets.US_ASCII));
      pool.shutdownNow();
    }
  }

  @Test
  void decodesChunkedBodies() throws Exception {
    try (ServerSocket server = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
      ExecutorService pool = Executors.newSingleThreadExecutor();
      pool.submit(() -> {
        try (Socket socket = server.accept()) {
          readHead(socket.getInputStream());
          byte[] response = (
              "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n"
                  + "5\r\nhello\r\n0\r\n\r\n"
          ).getBytes(StandardCharsets.US_ASCII);
          socket.getOutputStream().write(response);
          socket.getOutputStream().flush();
        } catch (Exception e) {
          throw new RuntimeException(e);
        }
      });
      PinnedHttp.Exchange exchange = PinnedHttp.exchange(
          "GET",
          URI.create("http://example.com:" + server.getLocalPort() + "/"),
          InetAddress.getByName("127.0.0.1"),
          java.util.Map.of(),
          null,
          Duration.ofSeconds(2),
          Duration.ofSeconds(2),
          1024
      );
      assertEquals("hello", new String(exchange.body(), StandardCharsets.US_ASCII));
      pool.shutdownNow();
    }
  }

  @Test
  void rejectsAShortContentLength() throws Exception {
    try (ServerSocket server = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
      ExecutorService pool = Executors.newSingleThreadExecutor();
      pool.submit(() -> {
        try (Socket socket = server.accept()) {
          readHead(socket.getInputStream());
          byte[] response = "HTTP/1.1 200 OK\r\nContent-Length: 5\r\nConnection: close\r\n\r\nok".getBytes(StandardCharsets.US_ASCII);
          socket.getOutputStream().write(response);
          socket.getOutputStream().flush();
        } catch (Exception e) {
          throw new RuntimeException(e);
        }
      });
      assertThrows(ApiException.class, () -> PinnedHttp.exchange(
          "GET",
          URI.create("http://example.com:" + server.getLocalPort() + "/"),
          InetAddress.getByName("127.0.0.1"),
          java.util.Map.of(),
          null,
          Duration.ofSeconds(2),
          Duration.ofSeconds(2),
          1024
      ));
      pool.shutdownNow();
    }
  }

  private static String readHead(InputStream in) throws Exception {
    StringBuilder head = new StringBuilder();
    int previous = 0;
    while (true) {
      int b = in.read();
      if (b < 0) {
        break;
      }
      head.append((char) b);
      if (previous == '\n' && b == '\r') {
        int next = in.read();
        if (next == '\n') {
          break;
        }
      }
      previous = b;
    }
    return head.toString();
  }
}

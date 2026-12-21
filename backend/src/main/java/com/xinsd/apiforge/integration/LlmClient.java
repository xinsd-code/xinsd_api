package com.xinsd.apiforge.integration;

import com.xinsd.apiforge.common.ApiException;
import com.xinsd.apiforge.common.Jsons;
import com.xinsd.apiforge.common.Values;
import org.springframework.stereotype.Component;

import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Component
public class LlmClient {
  private final OutboundHttpClient outboundHttpClient;
  /** LLM 生成可能远慢于普通出站调用，读超时独立配置，默认 120s */
  private final java.time.Duration readTimeout;

  public LlmClient(
      OutboundHttpClient outboundHttpClient,
      @org.springframework.beans.factory.annotation.Value("${app.http.llm-read-timeout-ms:120000}") long llmReadTimeoutMs
  ) {
    this.outboundHttpClient = outboundHttpClient;
    this.readTimeout = java.time.Duration.ofMillis(llmReadTimeoutMs);
  }

  public static String normalizeBaseUrl(String input) {
    return input == null ? "" : input.trim().replaceAll("/+$", "");
  }

  public static String chatEndpoint(String baseUrl) {
    String normalized = normalizeBaseUrl(baseUrl);
    if (normalized.isBlank()) return "";
    return normalized.endsWith("/chat/completions") ? normalized : normalized + "/chat/completions";
  }

  public static String embeddingEndpoint(String baseUrl) {
    String normalized = normalizeBaseUrl(baseUrl);
    if (normalized.isBlank()) return "";
    return normalized.endsWith("/embeddings") ? normalized : normalized + "/embeddings";
  }

  public static Map<String, String> headers(Map<String, Object> profile) {
    Map<String, String> headers = new LinkedHashMap<>();
    headers.put("Content-Type", "application/json");
    String authType = Values.trim(profile.get("authType"), "bearer");
    String token = Values.str(profile.get("authToken"), "");
    if ("bearer".equals(authType)) {
      headers.put("Authorization", "Bearer " + token);
    } else if ("custom-header".equals(authType)) {
      String headerName = Values.trim(profile.get("authHeaderName"), "");
      if (!headerName.isBlank()) {
        headers.put(headerName, token);
      }
    }
    return headers;
  }

  public String requestContent(Map<String, Object> profile, String modelId, String systemPrompt, List<Map<String, Object>> messages) {
    String endpoint = chatEndpoint(String.valueOf(profile.get("baseUrl")));
    if (endpoint.isBlank()) {
      throw new IllegalArgumentException("当前模型的 Base URL 无效。");
    }
    List<Map<String, Object>> payloadMessages = new ArrayList<>();
    payloadMessages.add(Map.of("role", "system", "content", systemPrompt));
    if (messages != null) {
      payloadMessages.addAll(messages);
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("model", modelId);
    body.put("stream", false);
    body.put("temperature", 0);
    body.put("messages", payloadMessages);
    try {
      HttpResponse<byte[]> response = outboundHttpClient.send("POST", endpoint, headers(profile), Jsons.write(body), readTimeout);
      String text = response.body() == null ? "" : new String(response.body(), StandardCharsets.UTF_8);
      Object parsed = Jsons.parse(text);
      if (response.statusCode() >= 400) {
        throw ApiException.badRequest(modelError(parsed));
      }
      return extractContent(parsed);
    } catch (ApiException | IllegalArgumentException e) {
      throw e;
    } catch (Exception e) {
      // 网络/超时等未预期失败此前为 500 裸奔（DEF-06/12a），统一 502 可读文案
      throw new ApiException(502, "模型服务调用失败，请稍后重试");
    }
  }

  public Map<String, Object> verify(Map<String, Object> profile) {
    String type = Values.trim(profile.get("modelType"), "chat");
    String endpoint = "embedding".equals(type) ? embeddingEndpoint(String.valueOf(profile.get("baseUrl"))) : chatEndpoint(String.valueOf(profile.get("baseUrl")));
    if (endpoint.isBlank()) {
      return Map.of("ok", false, "message", "当前模型的 Base URL 无效。");
    }
    try {
      Map<String, Object> body = new LinkedHashMap<>();
      body.put("model", profile.get("defaultModelId"));
      if ("embedding".equals(type)) {
        body.put("input", "衣服的质量杠杠的，很漂亮，不枉我等了这么久啊，喜欢，以后还来这里买");
        body.put("encoding_format", "float");
      } else {
        body.put("stream", false);
        body.put("temperature", 0);
        body.put("messages", List.of(
            Map.of("role", "system", "content", "You are a connection test assistant."),
            Map.of("role", "user", "content", "Reply with OK.")
        ));
      }
      HttpResponse<byte[]> response = outboundHttpClient.send("POST", endpoint, headers(profile), Jsons.write(body), readTimeout);
      String text = response.body() == null ? "" : new String(response.body(), StandardCharsets.UTF_8);
      Object parsed = Jsons.parse(text);
      if (response.statusCode() >= 400) {
        return Map.of("ok", false, "message", modelError(parsed));
      }
      return Map.of("ok", true, "message", ("embedding".equals(type) ? "Embedding" : "对话模型") + "连接测试通过：" + profile.get("defaultModelId"));
    } catch (Exception e) {
      return Map.of("ok", false, "message", e.getMessage() == null ? "模型连接测试失败" : e.getMessage());
    }
  }

  public static String extractJsonPayload(String content) {
    Matcher fenced = Pattern.compile("```(?:json)?\\s*([\\s\\S]*?)```", Pattern.CASE_INSENSITIVE).matcher(content == null ? "" : content);
    if (fenced.find()) {
      return fenced.group(1).trim();
    }
    int start = content.indexOf('{');
    int end = content.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return content.substring(start, end + 1);
    }
    throw new IllegalArgumentException("AI 未返回可解析的 JSON 内容");
  }

  private String extractContent(Object parsed) {
    if (parsed instanceof Map<?, ?> map) {
      Object choices = map.get("choices");
      if (choices instanceof List<?> list && !list.isEmpty() && list.get(0) instanceof Map<?, ?> choice) {
        Object message = choice.get("message");
        if (message instanceof Map<?, ?> msg && msg.get("content") != null) {
          return String.valueOf(msg.get("content"));
        }
      }
    }
    throw new IllegalArgumentException("AI 未返回内容");
  }

  private String modelError(Object parsed) {
    if (parsed instanceof Map<?, ?> map && map.get("error") instanceof Map<?, ?> error && error.get("message") != null) {
      return String.valueOf(error.get("message"));
    }
    if (parsed instanceof String text && !text.isBlank()) {
      return text;
    }
    return "模型请求失败";
  }
}

package com.xinsd.apiforge.integration;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class PromptLoader {
  private final Map<String, String> cache = new ConcurrentHashMap<>();

  public String load(String filename) {
    return cache.computeIfAbsent(filename, name -> {
      try {
        return new String(new ClassPathResource("prompts/" + name).getInputStream().readAllBytes(), StandardCharsets.UTF_8);
      } catch (Exception e) {
        throw new IllegalStateException("无法加载 prompt: " + name, e);
      }
    });
  }

  public String render(String template, Map<String, String> replacements) {
    String result = template;
    for (Map.Entry<String, String> entry : replacements.entrySet()) {
      result = result.replace("{{" + entry.getKey() + "}}", entry.getValue() == null ? "" : entry.getValue());
    }
    return result;
  }
}

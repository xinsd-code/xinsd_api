package com.xinsd.apiforge.module.proxy;

import com.xinsd.apiforge.module.proxy.dto.ProxyFailure;
import com.xinsd.apiforge.module.proxy.dto.ProxyRequest;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ProxyController {
  private final ProxyService proxyService;

  public ProxyController(ProxyService proxyService) {
    this.proxyService = proxyService;
  }

  @PostMapping("/api/proxy")
  public ResponseEntity<?> proxy(@RequestBody ProxyRequest body, HttpServletRequest request) {
    Object result = proxyService.proxy(body, request);
    if (result instanceof ProxyFailure failure) {
      return ResponseEntity.status(failure.status()).body(failure);
    }
    return ResponseEntity.ok(result);
  }
}

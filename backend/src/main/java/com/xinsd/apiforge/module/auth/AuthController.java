package com.xinsd.apiforge.module.auth;

import com.xinsd.apiforge.module.auth.dto.AuthInitResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
public class AuthController {
  private final SessionService sessionService;

  public AuthController(SessionService sessionService) {
    this.sessionService = sessionService;
  }

  @GetMapping("/api/auth/init")
  public AuthInitResponse init(HttpServletRequest request, HttpServletResponse response) {
    return sessionService.init(request, response);
  }

  @PostMapping("/api/auth/login")
  public AuthInitResponse login(@RequestBody Map<String, Object> body, HttpServletRequest request, HttpServletResponse response) {
    String password = body.get("password") == null ? "" : String.valueOf(body.get("password"));
    return sessionService.login(password, request, response);
  }
}

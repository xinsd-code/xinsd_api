package com.xinsd.apiforge.module.proxy.dto;

import java.util.Map;

public record ProxyRequest(String url, String method, Map<String, Object> headers, Object requestBody) {}

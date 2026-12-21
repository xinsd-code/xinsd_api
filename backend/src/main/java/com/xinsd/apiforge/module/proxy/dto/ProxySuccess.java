package com.xinsd.apiforge.module.proxy.dto;

import java.util.Map;

public record ProxySuccess(int status, String statusText, Map<String, String> headers, Object data, long time) {}

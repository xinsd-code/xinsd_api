package com.xinsd.apiforge.module.apiclient.dto;

public record ApiClientSummary(
    String id,
    String name,
    String url,
    String method,
    String description,
    String apiGroup,
    String createdAt,
    String updatedAt
) {}

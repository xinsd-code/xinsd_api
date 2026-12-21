package com.xinsd.apiforge.module.group.dto;

import java.util.List;

public record GroupVariablesResponse(List<GroupVariable> variables, boolean success) {}

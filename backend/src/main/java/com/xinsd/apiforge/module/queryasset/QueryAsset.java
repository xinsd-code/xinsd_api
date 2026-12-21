package com.xinsd.apiforge.module.queryasset;

import com.xinsd.apiforge.module.testing.TestDefinition;
import java.util.List;
import java.util.Map;

public record QueryAsset(String kind, String name, String description, String question,
    String databaseInstanceId, String sqlTemplate, List<Map<String,Object>> customParams,
    Metric metric, List<Example> examples) {
  public QueryAsset {
    customParams = customParams == null ? List.of() : customParams;
    examples = examples == null ? List.of() : examples;
    description = description == null ? "" : description;
    question = question == null ? "" : question;
  }
  public record Metric(String valueColumn,String unit,String definition,List<String> dimensions,String timeField) {
    public Metric { dimensions = dimensions == null ? List.of() : dimensions; timeField = timeField == null ? "" : timeField; }
  }
  public record Example(String name,Map<String,Object> params,List<TestDefinition.Assertion> assertions) {}
}

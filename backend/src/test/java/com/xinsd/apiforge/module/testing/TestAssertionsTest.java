package com.xinsd.apiforge.module.testing;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
class TestAssertionsTest {
  private boolean check(String target,String path,String op,Object expected,Object body){return Boolean.TRUE.equals(TestAssertions.evaluate(List.of(new TestDefinition.Assertion(target,path,op,expected)),200,42,body).get(0).get("passed"));}
  @Test void statusIsChecked(){assertTrue(check("status","","equals",200,Map.of()));assertFalse(check("status","","equals",201,Map.of()));}
  @Test void absentNeverPassesNotEquals(){assertFalse(check("body","/missing","notEquals",1,Map.of()));}
  @Test void nullDiffersFromMissing(){Map<String,Object> body=new HashMap<>();body.put("value",null);assertTrue(check("body","/value","exists",null,body));assertFalse(check("body","/missing","exists",null,body));}
  @Test void arraysAndEscapedKeys(){assertTrue(check("body","/a~1b/0/id","equals",1,Map.of("a/b",List.of(Map.of("id",1)))));}
  @Test void numericTypesCompareByValue(){assertTrue(check("body","/x","equals",1.0,Map.of("x",1)));assertFalse(check("body","/x","equals","1",Map.of("x",1)));}
  @Test void numericAssertionRejectsStrings(){assertFalse(check("body","/x","lt",3,Map.of("x","2")));assertTrue(check("duration","","lte",42,Map.of()));}
  @Test void emptyAndInvalidRulesRejected(){assertThrows(IllegalArgumentException.class,()->com.fasterxml.jackson.core.JsonPointer.compile("a.b"));assertThrows(RuntimeException.class,()->TestAssertions.validate(List.of()));assertThrows(RuntimeException.class,()->TestAssertions.validate(List.of(new TestDefinition.Assertion("body","/x","lt","3"))));}
  @Test void largeActualValueIsEvaluatedInFullAndPreviewIsBounded() {
    String text = "x".repeat(20000);
    var result = TestAssertions.evaluate(List.of(new TestDefinition.Assertion("body", "", "equals", text)), 200, 1, text).get(0);
    assertEquals(true, result.get("passed"));
    assertTrue(result.get("actual").toString().length() < 4100);
  }

}

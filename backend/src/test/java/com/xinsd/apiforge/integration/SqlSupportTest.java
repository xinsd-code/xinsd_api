package com.xinsd.apiforge.integration;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class SqlSupportTest {
  @Test
  void keepsAliasesInsideSingleQuoteLiteralsIntact() {
    // 字面量内的 " AS " 不是别名，整句必须原样保留
    String sql = "SELECT * FROM t WHERE note = 'hello AS x' AND id = 1";
    assertEquals(sql, SqlSupport.normalizeSqlForExecution("mysql", sql));
    assertEquals(sql, SqlSupport.normalizeSqlForExecution("pgsql", sql));
  }

  @Test
  void keepsSingleQuotedAliasAsIs() {
    assertEquals(
        "SELECT count(*) AS '总数' FROM t",
        SqlSupport.normalizeSqlForExecution("mysql", "SELECT count(*) AS '总数' FROM t")
    );
  }

  @Test
  void normalizesAliasesOutsideLiterals() {
    assertEquals(
        "SELECT name AS `user name` FROM t WHERE note = 'a AS b'",
        SqlSupport.normalizeSqlForExecution("mysql", "SELECT name AS user name FROM t WHERE note = 'a AS b'")
    );
    assertEquals(
        "SELECT name AS `用户` FROM t",
        SqlSupport.normalizeSqlForExecution("mysql", "SELECT name AS 用户 FROM t")
    );
    assertEquals(
        "SELECT name AS name FROM t",
        SqlSupport.normalizeSqlForExecution("mysql", "SELECT name AS name FROM t")
    );
  }

  @Test
  void leavesCastAndCteUntouched() {
    String cast = "SELECT CAST(1 AS DECIMAL(10,2)) AS amount FROM t";
    assertEquals(cast, SqlSupport.normalizeSqlForExecution("mysql", cast));
    String cte = "WITH t AS (SELECT 1 AS id) SELECT id FROM t";
    assertEquals(cte, SqlSupport.normalizeSqlForExecution("pgsql", cte));
    String nested = "SELECT * FROM (SELECT name AS 用户 FROM t) x";
    assertEquals(nested, SqlSupport.normalizeSqlForExecution("mysql", nested));
  }

  @Test
  void rejectsDdlHiddenBehindExplainAnalyze() {
    assertThrows(IllegalArgumentException.class,
        () -> SqlSupport.ensureReadonlySql("EXPLAIN ANALYZE CREATE TABLE pwn AS SELECT 1"));
    SqlSupport.ensureReadonlySql("EXPLAIN ANALYZE SELECT 1");
  }

  @Test
  void rejectsForUpdateInReadonlySql() {
    assertThrows(IllegalArgumentException.class,
        () -> SqlSupport.ensureReadonlySql("SELECT * FROM t WHERE id = 1 FOR UPDATE"));
    assertThrows(IllegalArgumentException.class,
        () -> SqlSupport.ensureReadonlySql("SELECT * FROM t WHERE id = 1 for share"));
  }

  @Test
  void allowsPlainReadonlySql() {
    SqlSupport.ensureReadonlySql("SELECT 1");
    SqlSupport.ensureReadonlySql("select id, name from users where created_at > '2026-01-01'");
  }

  @Test
  void rejectsKeywordsSplitByComments() {
    assertThrows(IllegalArgumentException.class,
        () -> SqlSupport.ensureReadonlySql("SELECT IN/**/TO OUT/**/FILE '/tmp/x'"));
    assertThrows(IllegalArgumentException.class,
        () -> SqlSupport.ensureReadonlySql("SELECT LOAD/**/_FILE('/etc/passwd')"));
    assertThrows(IllegalArgumentException.class,
        () -> SqlSupport.ensureReadonlySql("SELECT /*!50000 INTO OUTFILE '/tmp/x' */ 1"));
    SqlSupport.ensureReadonlySql("SELECT 1 /* comment */");
    SqlSupport.ensureReadonlySql("SELECT note FROM t WHERE note = 'hello -- world'");
  }

  @Test
  void literalContainingBlockedWordIsExemptedAfterDef52() {
    // DEF-52 字面量剥离：'...' 里是数据不是语句成分，"for update" 文本放行；
    // 语句成分位置的 FOR UPDATE 仍拦截（rejectsForUpdateInReadonlySql 覆盖）
    SqlSupport.ensureReadonlySql("SELECT * FROM t WHERE note = 'for update'");
  }
}

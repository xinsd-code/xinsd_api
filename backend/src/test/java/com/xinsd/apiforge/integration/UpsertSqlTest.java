package com.xinsd.apiforge.integration;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class UpsertSqlTest {
  @Test
  void buildsMysqlUpsertStatements() {
    assertEquals(
        "SELECT 1 FROM `users` WHERE `id` = ? AND `name` IS NULL LIMIT 1",
        UpsertSql.exists("mysql", "users", List.of("id", "name"), List.of(false, true))
    );
    assertEquals(
        "UPDATE `users` SET `id` = ?, `name` = ? WHERE `id` = ?",
        UpsertSql.update("mysql", "users", List.of("id", "name"), List.of("id"), List.of(false))
    );
    assertEquals(
        "INSERT INTO `users` (`id`, `name`) VALUES (?, ?)",
        UpsertSql.insert("mysql", "users", List.of("id", "name"))
    );
  }

  @Test
  void quotesPostgresIdentifiersAndRejectsInjection() {
    assertEquals(
        "INSERT INTO \"public\".\"users\" (\"id\") VALUES (?)",
        UpsertSql.insert("pgsql", "public.users", List.of("id"))
    );
    assertThrows(IllegalArgumentException.class, () -> UpsertSql.quote("mysql", "users`;drop"));
    assertThrows(IllegalArgumentException.class, () -> UpsertSql.quote("mysql", ""));
  }
}

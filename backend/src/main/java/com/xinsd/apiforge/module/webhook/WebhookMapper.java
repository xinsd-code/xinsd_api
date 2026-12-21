package com.xinsd.apiforge.module.webhook;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface WebhookMapper {
  @Select("""
      SELECT id, name, url, secret, events, enabled, created_at AS createdAt, updated_at AS updatedAt
      FROM webhooks ORDER BY created_at DESC
      """)
  List<WebhookRecord> findAll();

  @Select("SELECT id, name, url, secret, events, enabled, created_at AS createdAt, updated_at AS updatedAt FROM webhooks WHERE id = #{id}")
  WebhookRecord findById(String id);

  @Select("""
      SELECT id, name, url, secret, events, enabled, created_at AS createdAt, updated_at AS updatedAt
      FROM webhooks WHERE enabled = 1
      """)
  List<WebhookRecord> findEnabled();

  @Insert("""
      INSERT INTO webhooks (id, name, url, secret, events, enabled, created_at, updated_at)
      VALUES (#{id}, #{name}, #{url}, #{secret}, #{events}, #{enabled}, #{createdAt}, #{updatedAt})
      """)
  void insert(WebhookRecord record);

  @Update("""
      UPDATE webhooks SET name = #{name}, url = #{url}, secret = #{secret}, events = #{events}, enabled = #{enabled}, updated_at = #{updatedAt}
      WHERE id = #{id}
      """)
  int update(WebhookRecord record);

  @Delete("DELETE FROM webhooks WHERE id = #{id}")
  int delete(String id);
}

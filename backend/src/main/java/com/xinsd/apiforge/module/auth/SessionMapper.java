package com.xinsd.apiforge.module.auth;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface SessionMapper {
  @Insert("INSERT INTO sessions (id, user_id, workspace_id, created_at) VALUES (#{id}, #{userId}, #{workspaceId}, #{createdAt})")
  void insert(SessionRecord record);

  @Select("SELECT id, user_id AS userId, workspace_id AS workspaceId, created_at AS createdAt FROM sessions WHERE id = #{id}")
  SessionRecord findById(String id);

  @Delete("DELETE FROM sessions WHERE id = #{id}")
  void deleteById(String id);

  @Delete("DELETE FROM sessions WHERE created_at < #{cutoff}")
  void deleteExpired(String cutoff);
}

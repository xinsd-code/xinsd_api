package com.xinsd.apiforge.module.access;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface ApiForgeKeyMapper {
  @Insert("""
      INSERT INTO api_forge_keys (id, token, api_kind, api_id, method, path, expires_at, created_at)
      VALUES (#{id}, #{token}, #{apiKind}, #{apiId}, #{method}, #{path}, #{expiresAt}, #{createdAt})
      """)
  void insert(ApiForgeKeyRecord record);

  @Select("""
      SELECT id, token, api_kind AS apiKind, api_id AS apiId, method, path,
             expires_at AS expiresAt, created_at AS createdAt
      FROM api_forge_keys WHERE token = #{token}
      """)
  ApiForgeKeyRecord findByToken(String token);

  void deleteById(String id);

  @Delete("DELETE FROM api_forge_keys WHERE api_id = #{apiId}")
  int deleteByApiId(@Param("apiId") String apiId);

  @Delete("DELETE FROM api_forge_keys WHERE expires_at <= #{now}")
  void deleteExpired(String now);
}

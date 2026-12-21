package com.xinsd.apiforge.module.apiclient;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface ApiClientVersionMapper {

  @Select("SELECT id, client_id AS clientId, version, config, comment, created_at AS createdAt "
      + "FROM api_client_versions WHERE client_id = #{clientId} ORDER BY version DESC")
  List<ApiClientVersionRecord> listByClient(String clientId);

  @Select("SELECT id, client_id AS clientId, version, config, comment, created_at AS createdAt "
      + "FROM api_client_versions WHERE client_id = #{clientId} ORDER BY version DESC LIMIT 1")
  ApiClientVersionRecord findLatest(String clientId);

  @Select("SELECT id, client_id AS clientId, version, config, comment, created_at AS createdAt "
      + "FROM api_client_versions WHERE client_id = #{clientId} AND version = #{version}")
  ApiClientVersionRecord findByVersion(String clientId, int version);

  @Select("SELECT id, client_id AS clientId, version, config, comment, created_at AS createdAt "
      + "FROM api_client_versions WHERE client_id = #{clientId} AND id = #{versionId}")
  ApiClientVersionRecord findById(String clientId, Long versionId);

  @org.apache.ibatis.annotations.Delete("DELETE FROM api_client_versions WHERE client_id = #{clientId} AND id = #{versionId}")
  int deleteById(@org.apache.ibatis.annotations.Param("clientId") String clientId, @org.apache.ibatis.annotations.Param("versionId") Long versionId);

  @Insert("""
      INSERT INTO api_client_versions (client_id, version, config, comment, created_at)
      VALUES (#{clientId}, #{version}, #{config}, #{comment}, #{createdAt})
      """)
  @Options(useGeneratedKeys = true, keyProperty = "id")
  void insert(ApiClientVersionRecord record);

  @Delete("DELETE FROM api_client_versions WHERE client_id = #{clientId}")
  void deleteByClient(String clientId);
}

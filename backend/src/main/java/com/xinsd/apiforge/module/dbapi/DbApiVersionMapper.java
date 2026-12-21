package com.xinsd.apiforge.module.dbapi;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface DbApiVersionMapper {

  @Select("SELECT id, db_api_id AS dbApiId, version, config, comment, created_at AS createdAt "
      + "FROM db_api_versions WHERE db_api_id = #{dbApiId} ORDER BY version DESC")
  List<DbApiVersionRecord> listByApi(String dbApiId);

  @Select("SELECT id, db_api_id AS dbApiId, version, config, comment, created_at AS createdAt "
      + "FROM db_api_versions WHERE db_api_id = #{dbApiId} ORDER BY version DESC LIMIT 1")
  DbApiVersionRecord findLatest(String dbApiId);

  @Select("SELECT id, db_api_id AS dbApiId, version, config, comment, created_at AS createdAt "
      + "FROM db_api_versions WHERE db_api_id = #{dbApiId} AND version = #{version}")
  DbApiVersionRecord findByVersion(String dbApiId, int version);

  @Select("SELECT id, db_api_id AS dbApiId, version, config, comment, created_at AS createdAt "
      + "FROM db_api_versions WHERE db_api_id = #{dbApiId} AND id = #{versionId}")
  DbApiVersionRecord findById(String dbApiId, Long versionId);

  @Delete("DELETE FROM db_api_versions WHERE db_api_id = #{dbApiId} AND id = #{versionId}")
  int deleteById(@org.apache.ibatis.annotations.Param("dbApiId") String dbApiId, @org.apache.ibatis.annotations.Param("versionId") Long versionId);

  @Insert("""
      INSERT INTO db_api_versions (db_api_id, version, config, comment, created_at)
      VALUES (#{dbApiId}, #{version}, #{config}, #{comment}, #{createdAt})
      """)
  @Options(useGeneratedKeys = true, keyProperty = "id")
  void insert(DbApiVersionRecord record);

  @Delete("DELETE FROM db_api_versions WHERE db_api_id = #{dbApiId}")
  void deleteByApi(String dbApiId);
}

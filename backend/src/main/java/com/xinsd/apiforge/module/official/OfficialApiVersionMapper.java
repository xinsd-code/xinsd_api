package com.xinsd.apiforge.module.official;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface OfficialApiVersionMapper {

  @Select("SELECT id, official_api_id AS officialApiId, version, config, comment, created_at AS createdAt "
      + "FROM official_api_versions WHERE official_api_id = #{officialApiId} ORDER BY version DESC")
  List<OfficialApiVersionRecord> listByApi(String officialApiId);

  @Select("SELECT id, official_api_id AS officialApiId, version, config, comment, created_at AS createdAt "
      + "FROM official_api_versions WHERE official_api_id = #{officialApiId} ORDER BY version DESC LIMIT 1")
  OfficialApiVersionRecord findLatest(String officialApiId);

  @Select("SELECT id, official_api_id AS officialApiId, version, config, comment, created_at AS createdAt "
      + "FROM official_api_versions WHERE official_api_id = #{officialApiId} AND version = #{version}")
  OfficialApiVersionRecord findByVersion(String officialApiId, int version);

  @Select("SELECT id, official_api_id AS officialApiId, version, config, comment, created_at AS createdAt "
      + "FROM official_api_versions WHERE official_api_id = #{officialApiId} AND id = #{versionId}")
  OfficialApiVersionRecord findById(String officialApiId, Long versionId);

  @Insert("""
      INSERT INTO official_api_versions (official_api_id, version, config, comment, created_at)
      VALUES (#{officialApiId}, #{version}, #{config}, #{comment}, #{createdAt})
      """)
  @Options(useGeneratedKeys = true, keyProperty = "id")
  void insert(OfficialApiVersionRecord record);

  /** 删除单个历史版本（生效版本由 Service 层拦截，不会走到这里） */
  @Delete("DELETE FROM official_api_versions WHERE official_api_id = #{officialApiId} AND id = #{versionId}")
  int deleteById(@org.apache.ibatis.annotations.Param("officialApiId") String officialApiId, @org.apache.ibatis.annotations.Param("versionId") Long versionId);

  @Delete("DELETE FROM official_api_versions WHERE official_api_id = #{officialApiId}")
  void deleteByApi(String officialApiId);
}

package com.xinsd.apiforge.module.forward;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface ForwardVersionMapper {

  @Select("SELECT id, forward_id AS forwardId, version, config, comment, created_at AS createdAt "
      + "FROM forward_versions WHERE forward_id = #{forwardId} ORDER BY version DESC")
  List<ForwardVersionRecord> listByForward(String forwardId);

  @Select("SELECT id, forward_id AS forwardId, version, config, comment, created_at AS createdAt "
      + "FROM forward_versions WHERE forward_id = #{forwardId} ORDER BY version DESC LIMIT 1")
  ForwardVersionRecord findLatest(String forwardId);

  @Select("SELECT id, forward_id AS forwardId, version, config, comment, created_at AS createdAt "
      + "FROM forward_versions WHERE forward_id = #{forwardId} AND version = #{version}")
  ForwardVersionRecord findByVersion(String forwardId, int version);

  @Select("SELECT id, forward_id AS forwardId, version, config, comment, created_at AS createdAt "
      + "FROM forward_versions WHERE forward_id = #{forwardId} AND id = #{versionId}")
  ForwardVersionRecord findById(String forwardId, Long versionId);

  @Delete("DELETE FROM forward_versions WHERE forward_id = #{forwardId} AND id = #{versionId}")
  int deleteById(@org.apache.ibatis.annotations.Param("forwardId") String forwardId, @org.apache.ibatis.annotations.Param("versionId") Long versionId);

  @Insert("""
      INSERT INTO forward_versions (forward_id, version, config, comment, created_at)
      VALUES (#{forwardId}, #{version}, #{config}, #{comment}, #{createdAt})
      """)
  @Options(useGeneratedKeys = true, keyProperty = "id")
  void insert(ForwardVersionRecord record);

  @Delete("DELETE FROM forward_versions WHERE forward_id = #{forwardId}")
  void deleteByForward(String forwardId);
}

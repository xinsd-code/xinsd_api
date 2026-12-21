package com.xinsd.apiforge.module.project;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface ProjectAppApiMapper {
  @Insert("""
      INSERT INTO project_app_apis (id, project_app_id, official_api_id, qps, qpm, daily_limit, concurrent_limit, created_at, updated_at)
      VALUES (#{id}, #{projectAppId}, #{officialApiId}, #{qps,jdbcType=INTEGER}, #{qpm,jdbcType=INTEGER}, #{dailyLimit,jdbcType=INTEGER}, #{concurrentLimit,jdbcType=INTEGER}, #{createdAt}, #{updatedAt})
      """)
  void insert(ProjectAppApiRecord record);

  @Select("""
      SELECT id, project_app_id AS projectAppId, official_api_id AS officialApiId, qps, qpm, daily_limit, concurrent_limit,
             created_at AS createdAt, updated_at AS updatedAt
      FROM project_app_apis WHERE project_app_id = #{projectAppId} ORDER BY created_at ASC
      """)
  List<ProjectAppApiRecord> findByProject(String projectAppId);

  @Select("""
      SELECT id, project_app_id AS projectAppId, official_api_id AS officialApiId, qps, qpm, daily_limit, concurrent_limit,
             created_at AS createdAt, updated_at AS updatedAt
      FROM project_app_apis WHERE project_app_id = #{projectAppId} AND official_api_id = #{officialApiId}
      """)
  ProjectAppApiRecord find(String projectAppId, String officialApiId);

  @Update("""
      UPDATE project_app_apis
      SET qps = #{qps,jdbcType=INTEGER}, qpm = #{qpm,jdbcType=INTEGER}, daily_limit = #{dailyLimit,jdbcType=INTEGER}, concurrent_limit = #{concurrentLimit,jdbcType=INTEGER}, updated_at = #{updatedAt}
      WHERE id = #{id}
      """)
  int updateLimits(ProjectAppApiRecord record);

  @Delete("DELETE FROM project_app_apis WHERE id = #{id}")
  int delete(String id);

  @Delete("DELETE FROM project_app_apis WHERE project_app_id = #{projectAppId}")
  int deleteByProject(String projectAppId);

  @Delete("DELETE FROM project_app_apis WHERE official_api_id = #{officialApiId}")
  int deleteByOfficialApi(String officialApiId);

  @Select("SELECT COUNT(*) FROM project_app_apis WHERE project_app_id = #{projectAppId}")
  int countByProject(String projectAppId);
}

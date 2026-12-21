package com.xinsd.apiforge.module.official;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface OfficialApiMapper {

  @Select("SELECT id, name, method, path, source_type AS sourceType, source_id AS sourceId, source_name AS sourceName, "
      + "description, api_group AS apiGroup, redis_config AS redisConfig, current_version AS currentVersion, enabled, created_at AS createdAt, updated_at AS updatedAt "
      + "FROM official_apis ORDER BY created_at DESC")
  List<OfficialApiRecord> findAll();

  @Select("SELECT id, name, method, path, source_type AS sourceType, source_id AS sourceId, source_name AS sourceName, "
      + "description, api_group AS apiGroup, redis_config AS redisConfig, current_version AS currentVersion, enabled, created_at AS createdAt, updated_at AS updatedAt "
      + "FROM official_apis WHERE id = #{id}")
  OfficialApiRecord findById(String id);

  @Insert("""
      INSERT INTO official_apis (id, name, method, path, source_type, source_id, source_name, description, api_group, current_version, enabled, created_at, updated_at)
      VALUES (#{id}, #{name}, #{method}, #{path}, #{sourceType}, #{sourceId}, #{sourceName}, #{description}, #{apiGroup}, #{currentVersion}, #{enabled}, #{createdAt}, #{updatedAt})
      """)
  void insert(OfficialApiRecord record);

  @Update("""
      UPDATE official_apis
      SET name = #{name}, method = #{method}, path = #{path}, source_name = #{sourceName}, description = #{description},
          api_group = #{apiGroup}, current_version = #{currentVersion}, enabled = #{enabled}, updated_at = #{updatedAt}
      WHERE id = #{id}
      """)
  void update(OfficialApiRecord record);

  @Update("UPDATE official_apis SET redis_config = #{redisConfig}, updated_at = #{updatedAt} WHERE id = #{id}")
  void updateRedisConfig(String id, String redisConfig, String updatedAt);

  @Delete("DELETE FROM official_apis WHERE id = #{id}")
  int delete(String id);
}

package com.xinsd.apiforge.module.aimodel;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface AiModelMapper {
  @Select("""
      SELECT id, name, model_type AS modelType, base_url AS baseUrl, auth_type AS authType, auth_token AS authToken,
        auth_header_name AS authHeaderName, model_ids AS modelIds, default_model_id AS defaultModelId, is_default AS isDefault,
        created_at AS createdAt, updated_at AS updatedAt
      FROM ai_model_profiles ORDER BY model_type ASC, is_default DESC, updated_at DESC, created_at DESC
      """)
  List<AiModelRecord> findAll();

  @Select("""
      SELECT id, name, model_type AS modelType, base_url AS baseUrl, auth_type AS authType, auth_token AS authToken,
        auth_header_name AS authHeaderName, model_ids AS modelIds, default_model_id AS defaultModelId, is_default AS isDefault,
        created_at AS createdAt, updated_at AS updatedAt
      FROM ai_model_profiles WHERE id = #{id}
      """)
  AiModelRecord findById(String id);

  @Insert("""
      INSERT INTO ai_model_profiles (id, name, model_type, base_url, auth_type, auth_token, auth_header_name, model_ids, default_model_id, is_default, created_at, updated_at)
      VALUES (#{id}, #{name}, #{modelType}, #{baseUrl}, #{authType}, #{authToken}, #{authHeaderName}, #{modelIds}, #{defaultModelId}, #{isDefault}, #{createdAt}, #{updatedAt})
      """)
  void insert(AiModelRecord record);

  @Update("""
      UPDATE ai_model_profiles SET name=#{name}, model_type=#{modelType}, base_url=#{baseUrl}, auth_type=#{authType},
        auth_token=#{authToken}, auth_header_name=#{authHeaderName}, model_ids=#{modelIds}, default_model_id=#{defaultModelId},
        is_default=#{isDefault}, updated_at=#{updatedAt}
      WHERE id=#{id}
      """)
  int update(AiModelRecord record);

  @Update("UPDATE ai_model_profiles SET is_default = 0 WHERE model_type = #{modelType}")
  void clearDefault(String modelType);

  @Delete("DELETE FROM ai_model_profiles WHERE id=#{id}")
  int delete(String id);
}

import { AIModelProfile, AIModelSelection, AIModelType, CreateAIModelProfile } from './types';

export function normalizeBaseUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  return trimmed.replace(/\/+$/, '');
}

export function normalizeModelIds(modelIds: string[]): string[] {
  return Array.from(
    new Set(
      modelIds
        .map((modelId) => modelId.trim())
        .filter(Boolean)
    )
  );
}

export function buildAiChatEndpoint(baseUrl: string): string {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return '';
  return normalized.endsWith('/chat/completions') ? normalized : `${normalized}/chat/completions`;
}

export function buildEmbeddingEndpoint(baseUrl: string): string {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) return '';
  return normalized.endsWith('/embeddings') ? normalized : `${normalized}/embeddings`;
}

export function buildAIModelEndpoint(baseUrl: string, modelType: AIModelType): string {
  return modelType === 'embedding' ? buildEmbeddingEndpoint(baseUrl) : buildAiChatEndpoint(baseUrl);
}

export function getAIModelTypeLabel(modelType: AIModelType): string {
  return modelType === 'embedding' ? 'Embedding' : '对话模型';
}

export function sanitizeAIModelProfileInput(input: Partial<CreateAIModelProfile>): CreateAIModelProfile {
  const modelIds = normalizeModelIds(Array.isArray(input.modelIds) ? input.modelIds : []);
  const requestedDefaultModelId = typeof input.defaultModelId === 'string' ? input.defaultModelId.trim() : '';
  const defaultModelId = modelIds.includes(requestedDefaultModelId)
    ? requestedDefaultModelId
    : (modelIds[0] || '');
  const authType = input.authType === 'custom-header' || input.authType === 'none' ? input.authType : 'bearer';
  const modelType = input.modelType === 'embedding' ? 'embedding' : 'chat';

  return {
    name: typeof input.name === 'string' ? input.name.trim() : '',
    modelType,
    baseUrl: normalizeBaseUrl(typeof input.baseUrl === 'string' ? input.baseUrl : ''),
    authType,
    authToken: typeof input.authToken === 'string' ? input.authToken.trim() : '',
    authHeaderName: typeof input.authHeaderName === 'string' ? input.authHeaderName.trim() : '',
    modelIds,
    defaultModelId,
    isDefault: input.isDefault === true,
  };
}

export function validateAIModelProfileInput(
  data: CreateAIModelProfile,
  options?: { allowBlankAuthToken?: boolean }
): string | null {
  if (!data.name) return '模型名称不能为空';
  if (!data.baseUrl) return 'Base URL 不能为空';
  if (!data.modelIds.length) return '请至少配置一个 Model ID';
  if (!data.defaultModelId) return '请选择默认 Model ID';
  if (!data.modelIds.includes(data.defaultModelId)) return '默认 Model ID 必须来自已配置列表';
  // 编辑已有配置时 Token 留空表示沿用原值（由后端合并存储凭据完成校验）
  const allowBlankToken = options?.allowBlankAuthToken === true;
  if (data.authType === 'bearer' && !data.authToken && !allowBlankToken) return 'Bearer Token 不能为空';
  if (data.authType === 'custom-header') {
    if (!data.authHeaderName) return '自定义鉴权 Header 名称不能为空';
    if (!data.authToken && !allowBlankToken) return '自定义鉴权值不能为空';
  }
  return null;
}

export function flattenAIModelSelections(
  profiles: AIModelProfile[],
  modelType?: AIModelType
): AIModelSelection[] {
  const targetProfiles = modelType ? profiles.filter((profile) => profile.modelType === modelType) : profiles;

  return targetProfiles.flatMap((profile) => (
    profile.modelIds.map((modelId) => ({
      profileId: profile.id,
      profileName: profile.name,
      modelType: profile.modelType,
      baseUrl: profile.baseUrl,
      authType: profile.authType,
      authToken: profile.authToken,
      authHeaderName: profile.authHeaderName,
      modelId,
      isDefault: profile.isDefault && profile.defaultModelId === modelId,
    }))
  ));
}

export function getDefaultAIModelSelection(
  profiles: AIModelProfile[],
  modelType?: AIModelType
): AIModelSelection | null {
  const selections = flattenAIModelSelections(profiles, modelType);
  return selections.find((item) => item.isDefault) || selections[0] || null;
}

export function getAIModelSelectionKey(selection: Pick<AIModelSelection, 'profileId' | 'modelId'>): string {
  return `${selection.profileId}::${selection.modelId}`;
}

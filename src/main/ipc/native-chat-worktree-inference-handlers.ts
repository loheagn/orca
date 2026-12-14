import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import {
  DEFAULT_OPENROUTER_WORKTREE_MODEL,
  type OpenRouterWorktreeConfig,
  type SessionWorktreeInferenceRequest
} from '../../shared/native-chat/worktree-inference/session-worktree-inference'
import { inferSessionWorktree } from '../native-chat/worktree-inference/infer-session-worktree'
import {
  clearOpenRouterWorktreeApiKey,
  getOpenRouterWorktreeApiKeyStatus,
  saveOpenRouterWorktreeApiKey
} from '../native-chat/worktree-inference/openrouter-worktree-key-store'

async function readWorktreeInferenceConfig(): Promise<OpenRouterWorktreeConfig> {
  const status = await getOpenRouterWorktreeApiKeyStatus()
  return {
    ...status,
    defaultModel: DEFAULT_OPENROUTER_WORKTREE_MODEL
  }
}

export function registerNativeChatWorktreeInferenceHandlers(ipc: IpcHandleRegistrar): void {
  ipc.handle(
    'nativeChat:inferSessionWorktree',
    (_event, request: SessionWorktreeInferenceRequest) => inferSessionWorktree(request)
  )
  ipc.handle('nativeChat:getWorktreeInferenceConfig', readWorktreeInferenceConfig)
  ipc.handle('nativeChat:saveWorktreeInferenceApiKey', async (_event, apiKey: unknown) => {
    if (typeof apiKey !== 'string' || apiKey.trim().length === 0) {
      throw new Error('OpenRouter API key is required')
    }
    await saveOpenRouterWorktreeApiKey(apiKey)
    return readWorktreeInferenceConfig()
  })
  ipc.handle('nativeChat:clearWorktreeInferenceApiKey', async () => {
    await clearOpenRouterWorktreeApiKey()
    return readWorktreeInferenceConfig()
  })
}

import { createEncryptedApiKeyFileStore } from '../../credentials/encrypted-api-key-file-store'

const OPENROUTER_API_KEY_FILE = 'openrouter-api-key.enc'
const OPENROUTER_API_KEY_ENVELOPE_PREFIX = 'orca-openrouter-api-key:v1:'

const openRouterApiKeyStore = createEncryptedApiKeyFileStore({
  fileName: OPENROUTER_API_KEY_FILE,
  envelopePrefix: OPENROUTER_API_KEY_ENVELOPE_PREFIX,
  providerLabel: 'OpenRouter',
  logScope: 'worktree-inference'
})

function envOpenRouterApiKey(): string | null {
  const value = process.env.OPENROUTER_API_KEY?.trim()
  return value && value.length > 0 ? value : null
}

export async function getOpenRouterWorktreeApiKeyStatus(): Promise<{
  hasApiKey: boolean
  source: 'saved' | 'environment' | null
}> {
  if (await openRouterApiKeyStore.has()) {
    return { hasApiKey: true, source: 'saved' }
  }
  if (envOpenRouterApiKey() !== null) {
    return { hasApiKey: true, source: 'environment' }
  }
  return { hasApiKey: false, source: null }
}

export async function readOpenRouterWorktreeApiKey(): Promise<string | null> {
  const saved = await openRouterApiKeyStore.read()
  if (saved && saved.trim().length > 0) {
    return saved.trim()
  }
  return envOpenRouterApiKey()
}

export async function saveOpenRouterWorktreeApiKey(apiKey: string): Promise<void> {
  await openRouterApiKeyStore.save(apiKey)
}

export async function clearOpenRouterWorktreeApiKey(): Promise<void> {
  await openRouterApiKeyStore.clear()
}

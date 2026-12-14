import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  DEFAULT_OPENROUTER_WORKTREE_MODEL,
  type OpenRouterWorktreeConfig
} from '../../../../../shared/native-chat/worktree-inference/session-worktree-inference'

export function NativeChatWorktreeInferenceSetting({
  settings,
  updateSettings,
  title,
  description
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
  title: string
  description: string
}): React.JSX.Element {
  const t = useTranslate()
  const [config, setConfig] = useState<OpenRouterWorktreeConfig>({
    hasApiKey: false,
    source: null,
    defaultModel: DEFAULT_OPENROUTER_WORKTREE_MODEL
  })
  const [apiKeyDraft, setApiKeyDraft] = useState('')
  const [savingKey, setSavingKey] = useState(false)
  const [modelDraft, setModelDraft] = useState(
    () => settings.nativeChatWorktreeInferenceModel ?? DEFAULT_OPENROUTER_WORKTREE_MODEL
  )

  useEffect(() => {
    setModelDraft(settings.nativeChatWorktreeInferenceModel ?? DEFAULT_OPENROUTER_WORKTREE_MODEL)
  }, [settings.nativeChatWorktreeInferenceModel])

  useEffect(() => {
    let active = true
    const load = window.api?.nativeChat?.getWorktreeInferenceConfig
    if (!load) {
      return
    }
    void load()
      .then((loaded) => {
        if (active) {
          setConfig(loaded)
        }
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const handleSaveKey = async (): Promise<void> => {
    const trimmed = apiKeyDraft.trim()
    const save = window.api?.nativeChat?.saveWorktreeInferenceApiKey
    if (!trimmed || !save) {
      return
    }
    setSavingKey(true)
    try {
      const next = await save(trimmed)
      setConfig(next)
      setApiKeyDraft('')
      toast.success(
        t(
          'components.settings.nativeChat.worktreeInferenceApiKeySaved',
          'OpenRouter API key saved.'
        )
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setSavingKey(false)
    }
  }

  const handleClearKey = async (): Promise<void> => {
    const clear = window.api?.nativeChat?.clearWorktreeInferenceApiKey
    if (!clear) {
      return
    }
    setSavingKey(true)
    try {
      const next = await clear()
      setConfig(next)
      toast.success(
        t(
          'components.settings.nativeChat.worktreeInferenceApiKeyCleared',
          'OpenRouter API key removed.'
        )
      )
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setSavingKey(false)
    }
  }

  const commitModel = (): void => {
    const trimmed = modelDraft.trim()
    if (!trimmed || trimmed === DEFAULT_OPENROUTER_WORKTREE_MODEL) {
      setModelDraft(DEFAULT_OPENROUTER_WORKTREE_MODEL)
      if (settings.nativeChatWorktreeInferenceModel !== undefined) {
        updateSettings({ nativeChatWorktreeInferenceModel: undefined })
      }
      return
    }
    if (trimmed !== settings.nativeChatWorktreeInferenceModel) {
      updateSettings({ nativeChatWorktreeInferenceModel: trimmed })
    }
  }

  const statusLabel =
    config.source === 'saved'
      ? t('components.settings.nativeChat.worktreeInferenceKeySaved', 'Saved locally')
      : config.source === 'environment'
        ? t('components.settings.nativeChat.worktreeInferenceKeyEnv', 'From OPENROUTER_API_KEY')
        : t('components.settings.nativeChat.worktreeInferenceKeyNotSet', 'Not configured')

  return (
    <div className="flex flex-col gap-3 py-1">
      <div className="flex flex-col gap-0.5">
        <div className="text-sm font-medium text-foreground">{title}</div>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {t('components.settings.nativeChat.worktreeInferenceApiKeyLabel', 'OpenRouter API key')}
          </span>
          <span>{statusLabel}</span>
        </div>
        <div className="flex items-center gap-2">
          <Input
            type="password"
            variant="code"
            value={apiKeyDraft}
            onChange={(event) => setApiKeyDraft(event.target.value)}
            placeholder={
              config.hasApiKey
                ? t(
                    'components.settings.nativeChat.worktreeInferenceApiKeyReplacePlaceholder',
                    'Enter new sk-or-... key to replace'
                  )
                : t(
                    'components.settings.nativeChat.worktreeInferenceApiKeyPlaceholder',
                    'sk-or-...'
                  )
            }
            className="h-8 flex-1"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={savingKey || apiKeyDraft.trim().length === 0}
            onClick={() => void handleSaveKey()}
          >
            {t('common.save', 'Save')}
          </Button>
          {config.source === 'saved' ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={savingKey}
              onClick={() => void handleClearKey()}
            >
              {t('components.settings.nativeChat.worktreeInferenceApiKeyClear', 'Clear')}
            </Button>
          ) : null}
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="native-chat-worktree-inference-model"
          className="text-xs text-muted-foreground"
        >
          {t('components.settings.nativeChat.worktreeInferenceModelLabel', 'OpenRouter model')}
        </label>
        <Input
          id="native-chat-worktree-inference-model"
          type="text"
          variant="code"
          value={modelDraft}
          onChange={(event) => setModelDraft(event.target.value)}
          onBlur={commitModel}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              commitModel()
            }
          }}
          placeholder={DEFAULT_OPENROUTER_WORKTREE_MODEL}
          className="h-8"
        />
      </div>
    </div>
  )
}

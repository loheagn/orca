import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../search/settings-search-keywords'
import { WORKTREE_INFERENCE_SETTINGS_SECTION_ID } from '@/components/native-chat/composer/controls/NativeChatOpenWorktreeButton'

export function buildChatWorktreeInferenceSearchEntry() {
  return {
    targetSectionId: WORKTREE_INFERENCE_SETTINGS_SECTION_ID,
    title: translate(
      'components.settings.nativeChat.worktreeInferenceTitle',
      'Open session worktree in VS Code'
    ),
    description: translate(
      'components.settings.nativeChat.worktreeInferenceCopy',
      'Uses OpenRouter to infer the active git worktree path from the current chat session when clicking the VS Code button in the composer.'
    ),
    keywords: [
      ...translateSearchKeyword(
        'components.settings.nativeChat.worktreeInferenceSearchOpenRouter',
        'openrouter'
      ),
      ...translateSearchKeyword(
        'components.settings.nativeChat.worktreeInferenceSearchVsCode',
        'vscode'
      ),
      ...translateSearchKeyword(
        'components.settings.nativeChat.worktreeInferenceSearchWorktree',
        'worktree'
      )
    ]
  }
}

import { translate } from '@/i18n/i18n'
import {
  getScreenAlternateSubmitShortcutLabel,
  getScreenSubmitShortcutLabel
} from '@/lib/keyboard/screen-submit-shortcut'
import { translateSearchKeyword } from '../search/settings-search-keywords'
import type { SettingsSearchEntry } from '../search/settings-search'

export function buildChatComposerSendKeySearchEntry(): SettingsSearchEntry & {
  targetSectionId: string
} {
  return {
    targetSectionId: 'chat-composer-send-key',
    title: translate('components.settings.nativeChat.composerSendKeyTitle', 'Send messages with'),
    description: translate(
      'components.settings.nativeChat.composerSendKeyCopy',
      'Choose whether Enter or {{shortcut}} sends a message in chat. With {{shortcut}}, Enter adds a new line and {{alternateShortcut}} toggles queue or steer for one message.',
      {
        shortcut: getScreenSubmitShortcutLabel(),
        alternateShortcut: getScreenAlternateSubmitShortcutLabel()
      }
    ),
    keywords: [
      ...translateSearchKeyword(
        'components.settings.nativeChat.composerSendKeySearchEnter',
        'enter'
      ),
      ...translateSearchKeyword(
        'components.settings.nativeChat.composerSendKeySearchSend',
        'send key'
      ),
      ...translateSearchKeyword(
        'components.settings.nativeChat.composerSendKeySearchNewline',
        'new line'
      ),
      ...translateSearchKeyword(
        'components.settings.nativeChat.composerSendKeySearchShortcut',
        'cmd+enter'
      ),
      ...translateSearchKeyword(
        'components.settings.nativeChat.composerSendKeySearchCtrlEnter',
        'ctrl+enter'
      )
    ]
  }
}

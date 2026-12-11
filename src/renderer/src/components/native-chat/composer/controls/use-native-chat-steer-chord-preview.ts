import { useEffect, useState, type RefObject } from 'react'
import { useAppStore } from '@/store'
import type { NativeChatFollowUpBehavior } from '../../../../../../shared/native-chat/input/composer/native-chat-follow-up-behavior'
import {
  nativeChatComposerSendKey,
  type NativeChatComposerSendKey
} from '../../../../../../shared/native-chat/settings/native-chat-appearance-settings'
import { createNativeChatSteerChordPreviewHook } from '../../../../../../shared/native-chat/input/composer/use-native-chat-steer-chord-preview'

import type { NativeChatComposerSendIntent } from '../submit/native-chat-composer-send-intent'
import { isMacPlatform } from '../../pane/routing/native-chat-shortcut'

const useSteerChordPreview = createNativeChatSteerChordPreviewHook({ useEffect, useState })

/** Desktop's alternate chord: Cmd/Ctrl+Enter normally, or Cmd+Option / Ctrl+Alt+Enter when Cmd/Ctrl+Enter sends. */
export function useNativeChatSteerChordPreview(
  root: RefObject<HTMLElement | null>,
  sendState: {
    alternateSend?: NativeChatFollowUpBehavior
    hasDraft: boolean
    chordSteersHead: boolean
  },
  steerHead: (() => boolean) | undefined,
  send: (intent?: NativeChatComposerSendIntent) => void,
  pickerOpen: boolean,
  sendKeyProp?: NativeChatComposerSendKey
) {
  const configuredSendKey = useAppStore((s) => nativeChatComposerSendKey(s.settings))
  const sendKey = sendKeyProp ?? configuredSendKey
  return useSteerChordPreview(
    root,
    sendState,
    steerHead,
    () => send({ alternate: true }),
    pickerOpen,
    isMacPlatform() ? 'Meta' : 'Control',
    sendKey === 'mod-enter'
  )
}

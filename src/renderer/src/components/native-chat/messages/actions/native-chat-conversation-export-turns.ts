import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import { isNativeChatOrcaCard } from '../../../../../../shared/native-chat/native-chat-orca-card'
import { withoutNativeChatVisualDirectiveLines } from '../../../../../../shared/native-chat/visuals/native-chat-visual-directive'
import { nativeChatAgentRowWords } from '../rows/native-chat-message-row-words'
import type { Translate } from '../../../../i18n/use-translate'

export type ExportableConversationTurn = {
  turnKey: string
  /** 1-based chronological turn number for display in the picker and exported document. */
  index: number
  messageIds: readonly string[]
  userText: string
  assistantTexts: readonly string[]
  timestamp: number | null
  replyTimestamp: number | null
  userPreview: string
  assistantPreview: string
}

const PREVIEW_MAX_CHARS = 120

function collapsePreviewText(markdown: string): string {
  const cleaned = withoutNativeChatVisualDirectiveLines(markdown)
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_match, alt: string) => (alt ? `[${alt}]` : '[image]'))
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (cleaned.length <= PREVIEW_MAX_CHARS) {
    return cleaned
  }
  return `${cleaned.slice(0, PREVIEW_MAX_CHARS - 1).trimEnd()}…`
}

function isExportableUserMessage(message: NativeChatMessage): boolean {
  if (message.role !== 'user') {
    return false
  }
  if (
    message.orcaNotice !== undefined ||
    message.stoppedBeforeStart === true ||
    isNativeChatOrcaCard(message)
  ) {
    return false
  }
  return true
}

function isExportableAssistantMessage(message: NativeChatMessage): boolean {
  if (message.role !== 'assistant') {
    return false
  }
  if (message.orcaNotice !== undefined || isNativeChatOrcaCard(message)) {
    return false
  }
  return true
}

type MutableTurn = {
  turnKey: string
  messageIds: string[]
  userParts: string[]
  assistantParts: string[]
  timestamp: number | null
  replyTimestamp: number | null
}

/** Group transcript messages into chronological exportable turns (user prompt + assistant replies). */
export function buildExportableConversationTurns(
  messages: readonly NativeChatMessage[],
  turnKeys: readonly (string | undefined)[],
  t?: Translate
): ExportableConversationTurn[] {
  const turns: MutableTurn[] = []
  const byKey = new Map<string, MutableTurn>()
  let lastSyntheticKey: string | null = null

  const getOrCreateTurn = (key: string): MutableTurn => {
    let existing = byKey.get(key)
    if (!existing) {
      existing = {
        turnKey: key,
        messageIds: [],
        userParts: [],
        assistantParts: [],
        timestamp: null,
        replyTimestamp: null
      }
      byKey.set(key, existing)
      turns.push(existing)
    }
    return existing
  }

  messages.forEach((message, index) => {
    const isUser = isExportableUserMessage(message)
    const isAssistant = !isUser && isExportableAssistantMessage(message)
    if (!isUser && !isAssistant) {
      return
    }

    const rawWords = nativeChatAgentRowWords(message, t)
    const words = withoutNativeChatVisualDirectiveLines(rawWords).trim()
    if (!words) {
      return
    }

    const explicitKey = turnKeys[index]
    let resolvedKey: string
    if (explicitKey !== undefined) {
      resolvedKey = explicitKey
      lastSyntheticKey = null
    } else if (isUser) {
      resolvedKey = `synthetic:${message.id}`
      lastSyntheticKey = resolvedKey
    } else {
      resolvedKey = lastSyntheticKey ?? `synthetic:${message.id}`
    }

    const turn = getOrCreateTurn(resolvedKey)
    turn.messageIds.push(message.id)

    if (isUser) {
      turn.userParts.push(words)
      if (turn.timestamp === null && message.timestamp !== null) {
        turn.timestamp = message.timestamp
      }
    } else {
      turn.assistantParts.push(words)
      if (message.timestamp !== null) {
        turn.replyTimestamp = message.timestamp
        if (turn.timestamp === null) {
          turn.timestamp = message.timestamp
        }
      }
    }
  })

  return turns
    .filter((turn) => turn.userParts.length > 0 || turn.assistantParts.length > 0)
    .map((turn, idx) => {
      const userText = turn.userParts.join('\n\n')
      const assistantTexts = turn.assistantParts
      return {
        turnKey: turn.turnKey,
        index: idx + 1,
        messageIds: turn.messageIds,
        userText,
        assistantTexts,
        timestamp: turn.timestamp,
        replyTimestamp: turn.replyTimestamp,
        userPreview: collapsePreviewText(userText),
        assistantPreview: collapsePreviewText(assistantTexts.join('\n\n'))
      }
    })
}

/** Find the turnKey containing `messageId`, or fall back to the latest turn. */
export function findTurnKeyForMessage(
  turns: readonly ExportableConversationTurn[],
  messageId: string | undefined
): string | null {
  if (turns.length === 0) {
    return null
  }
  if (messageId) {
    const match = turns.find((turn) => turn.messageIds.includes(messageId))
    if (match) {
      return match.turnKey
    }
  }
  return turns.at(-1)?.turnKey ?? null
}

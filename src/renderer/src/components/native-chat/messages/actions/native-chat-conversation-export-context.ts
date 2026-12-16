import { createContext, useContext } from 'react'

export type ConversationExportRequest = {
  id: number
  initialMessageId?: string
}

export type NativeChatConversationExportController = {
  open: (initialMessageId?: string) => void
  close: () => void
  subscribe: (listener: (request: ConversationExportRequest | null) => void) => () => void
}

/** Isolated controller so opening/closing the conversation export dialog never re-renders transcript rows. */
export function createNativeChatConversationExportController(): NativeChatConversationExportController {
  let nextId = 1
  let current: ConversationExportRequest | null = null
  const listeners = new Set<(request: ConversationExportRequest | null) => void>()

  const emit = (): void => {
    for (const listener of listeners) {
      listener(current)
    }
  }

  return {
    open: (initialMessageId) => {
      current = { id: nextId++, initialMessageId }
      emit()
    },
    close: () => {
      if (current === null) {
        return
      }
      current = null
      emit()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      listener(current)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}

export const NativeChatConversationExportContext =
  createContext<NativeChatConversationExportController | null>(null)

export function useNativeChatConversationExport(): NativeChatConversationExportController | null {
  return useContext(NativeChatConversationExportContext)
}

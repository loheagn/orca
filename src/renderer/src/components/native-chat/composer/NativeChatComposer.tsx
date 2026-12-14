import { NativeChatTextAttachmentScope } from '../media/text/NativeChatTextAttachments'
import { forwardRef, useMemo } from 'react'
import { NativeChatOpenWorktreeContextValue } from './controls/NativeChatOpenWorktreeButton'
import { NativeChatComposerPane } from './NativeChatComposerPane'
import type {
  NativeChatComposerHandle,
  NativeChatComposerProps
} from './native-chat-composer-types'

export const NativeChatComposer = forwardRef<NativeChatComposerHandle, NativeChatComposerProps>(
  function NativeChatComposer(props, ref): React.JSX.Element {
    const openWorktreeContext = useMemo(
      () =>
        props.editSession || props.launchPrompt
          ? null
          : {
              terminalTabId: props.terminalTabId,
              draftScopeKey: props.draftScopeKey ?? props.paneKey,
              agent: props.agent,
              structuredTransport: props.structuredTransport,
              messages: props.recallSource?.messages
            },
      [
        props.editSession,
        props.launchPrompt,
        props.terminalTabId,
        props.draftScopeKey,
        props.paneKey,
        props.agent,
        props.structuredTransport,
        props.recallSource?.messages
      ]
    )
    return (
      <NativeChatTextAttachmentScope enabled>
        <NativeChatOpenWorktreeContextValue.Provider value={openWorktreeContext}>
          <NativeChatComposerPane {...props} ref={ref} />
        </NativeChatOpenWorktreeContextValue.Provider>
      </NativeChatTextAttachmentScope>
    )
  }
)

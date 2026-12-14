import { describe, expect, it } from 'vitest'
import type { NativeChatMessage } from '../native-chat-types'
import {
  buildSessionWorktreeInferenceInput,
  parseOpenRouterWorktreeResponse
} from './session-worktree-inference'

function makeMessage(
  id: string,
  role: NativeChatMessage['role'],
  blocks: NativeChatMessage['blocks']
): NativeChatMessage {
  return {
    id,
    role,
    source: 'transcript',
    timestamp: 1,
    blocks
  }
}

describe('session-worktree-inference', () => {
  it('extracts relative and absolute worktree paths while ignoring temp and agent config dirs', () => {
    const messages: NativeChatMessage[] = [
      makeMessage('m1', 'user', [{ type: 'text', text: '把改动拆到本地 worktree 里' }]),
      makeMessage('m2', 'assistant', [
        {
          type: 'tool-call',
          name: 'Read',
          input: { file_path: '/Users/dev/.claude/skills/foo/SKILL.md' }
        },
        {
          type: 'tool-call',
          name: 'Bash',
          input: {
            command: 'git -C worktrees/multi-chunks/grofed status --short && cd $w',
            description: 'check status'
          }
        },
        {
          type: 'tool-call',
          name: 'Read',
          input: { file_path: '/private/tmp/claude-501/task.output' }
        },
        {
          type: 'text',
          text: '- **Worktree**：`/Users/dev/workspace/worktrees/multi-chunks/grofed`'
        }
      ])
    ]

    const result = buildSessionWorktreeInferenceInput(messages, '/Users/dev/workspace')
    expect(result.candidatePaths[0]).toBe('/Users/dev/workspace/worktrees/multi-chunks/grofed')
    expect(result.candidatePaths.some((p) => p.includes('/.claude/'))).toBe(false)
    expect(result.candidatePaths.some((p) => p.includes('/private/tmp/'))).toBe(false)
    expect(result.candidatePaths.some((p) => p.includes('$'))).toBe(false)
    expect(result.turns.some((t) => t.role === 'user')).toBe(true)
    expect(result.turns.some((t) => t.role === 'assistant')).toBe(true)
  })

  it('parses JSON, fenced JSON, candidates list, and null worktree responses', () => {
    expect(
      parseOpenRouterWorktreeResponse(
        '```json\n{"worktreePath": "/Users/dev/workspace/worktrees/multi-chunks/grofed", "candidates": ["/Users/dev/workspace/worktrees/multi-chunks/grofed", "/Users/dev/workspace/repos/grofed"], "reason": "active"}\n```'
      )
    ).toEqual({
      worktreePath: '/Users/dev/workspace/worktrees/multi-chunks/grofed',
      candidates: [
        '/Users/dev/workspace/worktrees/multi-chunks/grofed',
        '/Users/dev/workspace/repos/grofed'
      ],
      reason: 'active'
    })

    expect(parseOpenRouterWorktreeResponse('{"worktreePath": null, "reason": "none"}')).toEqual({
      worktreePath: null,
      candidates: [],
      reason: 'none'
    })
  })
})

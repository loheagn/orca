// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  buildPinnedWorktreeWorkspaceKey,
  clearPinnedWorktreePath,
  getPinnedWorktreeStoreSnapshot,
  resetPinnedWorktreeStoreCache,
  resolvePinnedWorktreeFromSnapshot,
  savePinnedWorktreePath
} from './native-chat-pinned-worktree-store'

describe('native-chat-pinned-worktree-store', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetPinnedWorktreeStoreCache()
  })

  it('shares workspace-level pins across sessions while allowing per-session overrides', () => {
    const wsKey = buildPinnedWorktreeWorkspaceKey({
      hostId: 'local',
      worktreeId: 'folder:multi-chunks',
      workspacePath: '/Users/dev/workspace'
    })
    const otherWsKey = buildPinnedWorktreeWorkspaceKey({
      hostId: 'local',
      worktreeId: 'folder:other-task',
      workspacePath: '/Users/dev/workspace'
    })
    expect(wsKey).not.toBeNull()
    expect(wsKey).not.toBe(otherWsKey)

    // Pinning at workspace scope applies to every session in that workspace.
    savePinnedWorktreePath(
      'workspace',
      wsKey!,
      '/Users/dev/workspace/worktrees/multi-chunks/grofed'
    )
    const snap1 = getPinnedWorktreeStoreSnapshot()
    expect(resolvePinnedWorktreeFromSnapshot(snap1, wsKey, 'structured:s1')).toEqual({
      workspacePath: '/Users/dev/workspace/worktrees/multi-chunks/grofed',
      sessionPath: null,
      effectivePath: '/Users/dev/workspace/worktrees/multi-chunks/grofed',
      effectiveScope: 'workspace'
    })
    expect(resolvePinnedWorktreeFromSnapshot(snap1, wsKey, 'structured:s2')).toEqual({
      workspacePath: '/Users/dev/workspace/worktrees/multi-chunks/grofed',
      sessionPath: null,
      effectivePath: '/Users/dev/workspace/worktrees/multi-chunks/grofed',
      effectiveScope: 'workspace'
    })
    // A different sidebar workspace sharing the same root path stays isolated.
    expect(
      resolvePinnedWorktreeFromSnapshot(snap1, otherWsKey, 'structured:s3').effectivePath
    ).toBeNull()

    // A session override applies only to that specific session.
    savePinnedWorktreePath('session', 'structured:s2', '/Users/dev/workspace/worktrees/s2/repo')
    const snap2 = getPinnedWorktreeStoreSnapshot()
    expect(resolvePinnedWorktreeFromSnapshot(snap2, wsKey, 'structured:s1').effectivePath).toBe(
      '/Users/dev/workspace/worktrees/multi-chunks/grofed'
    )
    expect(resolvePinnedWorktreeFromSnapshot(snap2, wsKey, 'structured:s2')).toEqual({
      workspacePath: '/Users/dev/workspace/worktrees/multi-chunks/grofed',
      sessionPath: '/Users/dev/workspace/worktrees/s2/repo',
      effectivePath: '/Users/dev/workspace/worktrees/s2/repo',
      effectiveScope: 'session'
    })

    // Clearing the session override falls back to the workspace pin.
    clearPinnedWorktreePath('session', 'structured:s2')
    const snap3 = getPinnedWorktreeStoreSnapshot()
    expect(resolvePinnedWorktreeFromSnapshot(snap3, wsKey, 'structured:s2')).toEqual({
      workspacePath: '/Users/dev/workspace/worktrees/multi-chunks/grofed',
      sessionPath: null,
      effectivePath: '/Users/dev/workspace/worktrees/multi-chunks/grofed',
      effectiveScope: 'workspace'
    })

    // Clearing the workspace pin resets all unoverridden sessions.
    clearPinnedWorktreePath('workspace', wsKey!)
    const snap4 = getPinnedWorktreeStoreSnapshot()
    expect(
      resolvePinnedWorktreeFromSnapshot(snap4, wsKey, 'structured:s1').effectivePath
    ).toBeNull()
  })

  it('migrates legacy v1 session pins when reading v2', () => {
    window.localStorage.setItem(
      'orca:native-chat:pinned-worktree:v1',
      JSON.stringify({
        'structured:legacy': { path: '/Users/dev/workspace/worktrees/old/repo', updatedAt: 100 }
      })
    )
    resetPinnedWorktreeStoreCache()
    const snap = getPinnedWorktreeStoreSnapshot()
    expect(resolvePinnedWorktreeFromSnapshot(snap, null, 'structured:legacy')).toEqual({
      workspacePath: null,
      sessionPath: '/Users/dev/workspace/worktrees/old/repo',
      effectivePath: '/Users/dev/workspace/worktrees/old/repo',
      effectiveScope: 'session'
    })
  })
})

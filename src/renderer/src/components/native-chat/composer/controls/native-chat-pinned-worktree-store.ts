import { isPlainRecord } from '../../../../../../shared/native-chat/worktree-inference/session-worktree-inference-types'

const LEGACY_V1_STORAGE_KEY = 'orca:native-chat:pinned-worktree:v1'
const STORAGE_KEY = 'orca:native-chat:pinned-worktree:v2'
const MAX_ENTRIES_PER_SCOPE = 500

export type PinnedWorktreeScope = 'workspace' | 'session'

type PinnedWorktreeEntry = {
  path: string
  updatedAt: number
}

export type PinnedWorktreeStoreSnapshot = {
  readonly workspaces: Readonly<Record<string, PinnedWorktreeEntry>>
  readonly sessions: Readonly<Record<string, PinnedWorktreeEntry>>
}

const EMPTY_SNAPSHOT: PinnedWorktreeStoreSnapshot = {
  workspaces: {},
  sessions: {}
}

let cachedSnapshot: PinnedWorktreeStoreSnapshot | null = null
const listeners = new Set<() => void>()
let storageListenerAttached = false

function parseEntriesMap(raw: unknown): Record<string, PinnedWorktreeEntry> {
  if (!isPlainRecord(raw)) {
    return {}
  }
  const result: Record<string, PinnedWorktreeEntry> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (
      isPlainRecord(value) &&
      typeof value.path === 'string' &&
      value.path.trim().length > 0 &&
      typeof value.updatedAt === 'number' &&
      Number.isFinite(value.updatedAt)
    ) {
      result[key] = { path: value.path.trim(), updatedAt: value.updatedAt }
    }
  }
  return result
}

function pruneEntries(
  entries: Record<string, PinnedWorktreeEntry>
): Record<string, PinnedWorktreeEntry> {
  const sorted = Object.entries(entries)
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
    .slice(0, MAX_ENTRIES_PER_SCOPE)
  return Object.fromEntries(sorted)
}

function readSnapshotFromStorage(): PinnedWorktreeStoreSnapshot {
  if (typeof window === 'undefined' || !window.localStorage) {
    return EMPTY_SNAPSHOT
  }
  try {
    const rawV2 = window.localStorage.getItem(STORAGE_KEY)
    if (rawV2) {
      const parsed: unknown = JSON.parse(rawV2)
      if (isPlainRecord(parsed)) {
        return {
          workspaces: parseEntriesMap(parsed.workspaces),
          sessions: parseEntriesMap(parsed.sessions)
        }
      }
    }
    // Migrate legacy v1 session pins if v2 has not been written yet.
    const rawV1 = window.localStorage.getItem(LEGACY_V1_STORAGE_KEY)
    if (rawV1) {
      const parsedV1: unknown = JSON.parse(rawV1)
      return {
        workspaces: {},
        sessions: parseEntriesMap(parsedV1)
      }
    }
  } catch {
    return EMPTY_SNAPSHOT
  }
  return EMPTY_SNAPSHOT
}

function writeSnapshotToStorage(snapshot: PinnedWorktreeStoreSnapshot): void {
  cachedSnapshot = snapshot
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const isEmpty =
        Object.keys(snapshot.workspaces).length === 0 && Object.keys(snapshot.sessions).length === 0
      if (isEmpty) {
        window.localStorage.removeItem(STORAGE_KEY)
      } else {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
      }
      window.localStorage.removeItem(LEGACY_V1_STORAGE_KEY)
    } catch {
      // Ignore storage quota or restricted-environment errors.
    }
  }
  for (const listener of listeners) {
    listener()
  }
}

function ensureStorageListener(): void {
  if (storageListenerAttached || typeof window === 'undefined') {
    return
  }
  storageListenerAttached = true
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY || event.key === LEGACY_V1_STORAGE_KEY || event.key === null) {
      cachedSnapshot = null
      for (const listener of listeners) {
        listener()
      }
    }
  })
}

export function getPinnedWorktreeStoreSnapshot(): PinnedWorktreeStoreSnapshot {
  if (cachedSnapshot === null) {
    cachedSnapshot = readSnapshotFromStorage()
  }
  return cachedSnapshot
}

export function getEmptyPinnedWorktreeStoreSnapshot(): PinnedWorktreeStoreSnapshot {
  return EMPTY_SNAPSHOT
}

export function subscribePinnedWorktreeStore(listener: () => void): () => void {
  ensureStorageListener()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Test-only: drop in-memory snapshot cache after resetting localStorage. */
export function resetPinnedWorktreeStoreCache(): void {
  cachedSnapshot = null
}

export function buildPinnedWorktreeWorkspaceKey(input: {
  hostId?: string | null
  worktreeId?: string | null
  workspacePath?: string | null
}): string | null {
  const host = input.hostId?.trim() || 'local'
  const worktreeId = input.worktreeId?.trim()
  if (worktreeId) {
    return `workspace:${host}:${worktreeId}`
  }
  const workspacePath = input.workspacePath?.trim()
  if (workspacePath) {
    return `workspace-path:${host}:${workspacePath}`
  }
  return null
}

export function resolvePinnedWorktreeFromSnapshot(
  snapshot: PinnedWorktreeStoreSnapshot,
  workspaceKey: string | null,
  sessionScopeKey: string
): {
  workspacePath: string | null
  sessionPath: string | null
  effectivePath: string | null
  effectiveScope: PinnedWorktreeScope | null
} {
  const normalizedWorkspaceKey = workspaceKey?.trim() || null
  const normalizedSessionKey = sessionScopeKey.trim()
  const workspacePath = normalizedWorkspaceKey
    ? (snapshot.workspaces[normalizedWorkspaceKey]?.path ?? null)
    : null
  const sessionPath = normalizedSessionKey
    ? (snapshot.sessions[normalizedSessionKey]?.path ?? null)
    : null
  if (sessionPath) {
    return { workspacePath, sessionPath, effectivePath: sessionPath, effectiveScope: 'session' }
  }
  if (workspacePath) {
    return { workspacePath, sessionPath, effectivePath: workspacePath, effectiveScope: 'workspace' }
  }
  return { workspacePath: null, sessionPath: null, effectivePath: null, effectiveScope: null }
}

export function savePinnedWorktreePath(
  scope: PinnedWorktreeScope,
  key: string,
  worktreePath: string
): void {
  const normalizedKey = key.trim()
  const normalizedPath = worktreePath.trim()
  if (!normalizedKey || !normalizedPath) {
    return
  }
  const current = getPinnedWorktreeStoreSnapshot()
  const entry: PinnedWorktreeEntry = { path: normalizedPath, updatedAt: Date.now() }
  if (scope === 'workspace') {
    writeSnapshotToStorage({
      workspaces: pruneEntries({ ...current.workspaces, [normalizedKey]: entry }),
      sessions: current.sessions
    })
    return
  }
  writeSnapshotToStorage({
    workspaces: current.workspaces,
    sessions: pruneEntries({ ...current.sessions, [normalizedKey]: entry })
  })
}

export function clearPinnedWorktreePath(scope: PinnedWorktreeScope, key: string): void {
  const normalizedKey = key.trim()
  if (!normalizedKey) {
    return
  }
  const current = getPinnedWorktreeStoreSnapshot()
  if (scope === 'workspace') {
    if (!(normalizedKey in current.workspaces)) {
      return
    }
    const nextWorkspaces = { ...current.workspaces }
    delete nextWorkspaces[normalizedKey]
    writeSnapshotToStorage({ workspaces: nextWorkspaces, sessions: current.sessions })
    return
  }
  if (!(normalizedKey in current.sessions)) {
    return
  }
  const nextSessions = { ...current.sessions }
  delete nextSessions[normalizedKey]
  writeSnapshotToStorage({ workspaces: current.workspaces, sessions: nextSessions })
}

import { stat } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import type { SessionWorktreeCandidate } from '../../../shared/native-chat/worktree-inference/session-worktree-inference-types'

const MAX_GIT_ROOT_WALK_DEPTH = 6

export type VerifiedLocalCandidate = {
  path: string
  kind: 'git-worktree' | 'git-repo' | 'dir'
}

const CANDIDATE_RANK: Record<VerifiedLocalCandidate['kind'], number> = {
  'git-worktree': 3,
  'git-repo': 2,
  dir: 1
}

async function statSafe(targetPath: string) {
  try {
    return await stat(targetPath)
  } catch {
    return null
  }
}

export async function detectLocalGitRoot(startDir: string): Promise<VerifiedLocalCandidate | null> {
  const home = resolve(homedir())
  let current = resolve(startDir)
  for (let depth = 0; depth <= MAX_GIT_ROOT_WALK_DEPTH; depth += 1) {
    const gitEntry = await statSafe(join(current, '.git'))
    if (gitEntry) {
      if (gitEntry.isFile()) {
        return { path: current, kind: 'git-worktree' }
      }
      if (gitEntry.isDirectory()) {
        return { path: current, kind: 'git-repo' }
      }
    }
    if (current === home) {
      break
    }
    const parent = dirname(current)
    if (parent === current) {
      break
    }
    current = parent
  }
  return null
}

export async function resolveExistingLocalDirectory(
  rawPath: string,
  workspacePath?: string
): Promise<string | null> {
  const resolved = isAbsolute(rawPath)
    ? resolve(rawPath)
    : workspacePath
      ? resolve(workspacePath, rawPath)
      : null
  if (!resolved) {
    return null
  }
  const info = await statSafe(resolved)
  if (!info) {
    return null
  }
  return info.isDirectory() ? resolved : dirname(resolved)
}

export async function inspectLocalWorktreeCandidates(
  candidatePaths: readonly string[],
  workspacePath?: string
): Promise<VerifiedLocalCandidate[]> {
  const verified = new Map<string, VerifiedLocalCandidate>()
  const add = (candidate: VerifiedLocalCandidate): void => {
    const existing = verified.get(candidate.path)
    if (!existing || CANDIDATE_RANK[candidate.kind] > CANDIDATE_RANK[existing.kind]) {
      verified.set(candidate.path, candidate)
    }
  }

  const allPaths = workspacePath ? [...candidatePaths, workspacePath] : [...candidatePaths]
  await Promise.all(
    allPaths.slice(0, 32).map(async (rawPath) => {
      const dir = await resolveExistingLocalDirectory(rawPath, workspacePath)
      if (!dir) {
        return
      }
      const gitRoot = await detectLocalGitRoot(dir)
      add(gitRoot ?? { path: dir, kind: 'dir' })
    })
  )

  return [...verified.values()]
    .sort((a, b) => CANDIDATE_RANK[b.kind] - CANDIDATE_RANK[a.kind])
    .slice(0, 20)
}

export async function normalizeInferredLocalWorktreePath(
  rawPath: string | null,
  workspacePath: string | undefined,
  verifiedCandidates: readonly VerifiedLocalCandidate[]
): Promise<{ path: string; source: 'inferred' | 'workspace-fallback' } | null> {
  if (rawPath) {
    const dir = await resolveExistingLocalDirectory(rawPath, workspacePath)
    if (dir) {
      const gitRoot = await detectLocalGitRoot(dir)
      // If the LLM pointed to a subdir inside a git worktree/repo, open the git root instead.
      return { path: gitRoot?.path ?? dir, source: 'inferred' }
    }
    const normalized = rawPath.replace(/[\\/]+$/, '')
    const matched = verifiedCandidates.find(
      (candidate) =>
        candidate.kind === 'git-worktree' &&
        (normalized.startsWith(candidate.path) || candidate.path.endsWith(normalized))
    )
    if (matched) {
      return { path: matched.path, source: 'inferred' }
    }
  }
  if (workspacePath) {
    const workspaceDir = await resolveExistingLocalDirectory(workspacePath)
    if (workspaceDir) {
      return { path: workspaceDir, source: 'workspace-fallback' }
    }
  }
  return null
}

async function resolveCandidateKind(
  dirPath: string,
  workspaceResolved: string | null,
  verifiedByPath: ReadonlyMap<string, VerifiedLocalCandidate>
): Promise<SessionWorktreeCandidate['kind']> {
  const known = verifiedByPath.get(dirPath)
  if (known) {
    if (known.kind === 'dir' && workspaceResolved && dirPath === workspaceResolved) {
      return 'workspace'
    }
    return known.kind
  }
  const gitRoot = await detectLocalGitRoot(dirPath)
  if (gitRoot && gitRoot.path === dirPath) {
    return gitRoot.kind
  }
  if (workspaceResolved && dirPath === workspaceResolved) {
    return 'workspace'
  }
  return 'dir'
}

export async function buildLocalWorktreeCandidates(input: {
  primaryPath: string
  llmCandidates: readonly string[]
  verifiedCandidates: readonly VerifiedLocalCandidate[]
  workspacePath?: string
}): Promise<SessionWorktreeCandidate[]> {
  const workspaceResolved = input.workspacePath
    ? await resolveExistingLocalDirectory(input.workspacePath)
    : null
  const verifiedByPath = new Map(input.verifiedCandidates.map((item) => [item.path, item]))
  const result: SessionWorktreeCandidate[] = []
  const seen = new Set<string>()

  const pushCandidate = (candidate: SessionWorktreeCandidate): void => {
    if (seen.has(candidate.path)) {
      return
    }
    seen.add(candidate.path)
    result.push(candidate)
  }

  pushCandidate({
    path: input.primaryPath,
    kind: await resolveCandidateKind(input.primaryPath, workspaceResolved, verifiedByPath),
    recommended: true
  })

  for (const raw of input.llmCandidates.slice(0, 8)) {
    const dir = await resolveExistingLocalDirectory(raw, input.workspacePath)
    if (!dir) {
      continue
    }
    const gitRoot = await detectLocalGitRoot(dir)
    const target = gitRoot?.path ?? dir
    pushCandidate({
      path: target,
      kind: await resolveCandidateKind(target, workspaceResolved, verifiedByPath)
    })
  }

  for (const verified of input.verifiedCandidates) {
    const kind =
      verified.kind === 'dir' && workspaceResolved && verified.path === workspaceResolved
        ? 'workspace'
        : verified.kind
    pushCandidate({ path: verified.path, kind })
  }

  if (workspaceResolved) {
    pushCandidate({
      path: workspaceResolved,
      kind: await resolveCandidateKind(workspaceResolved, workspaceResolved, verifiedByPath)
    })
  }

  return result.slice(0, 12)
}

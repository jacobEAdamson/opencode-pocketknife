# Agent Instructions — opencode-pocketknife

Read this before changing code.

## Workflow: TDD

1. **Red** — write a failing Vitest test that states the behaviour.
2. **Green** — write the smallest implementation that passes.
3. **Refactor** — clean up with the suite green.
4. **Gate** — run `npm run ci`; it must pass before reporting done.

Never weaken or delete a test to make the suite pass.

## Scripts are the only interface

Use `npm run ci`, `npm run test`, `npm run typecheck`, `npm run lint`, and
`npm run build`. Do not run raw `npx vitest`, `npx tsc`, or `npx eslint` when a
script exists.

Repository scripts are Bash only. Do not add PowerShell (`.ps1`) or batch
(`.cmd`) scripts. Keep shell scripts LF-terminated.

## Architecture rules

- The plugin is a thin adapter over testable core modules.
- Tool registration and model gating are separate from patch parsing and file IO.
- No `any`. No non-null assertions. No casts that hide a union.
- Files stay under 400 lines.
- Core logic must not import OpenCode APIs.
- All filesystem paths resolve from the session location and stay inside the
  allowed root unless `allowOutsideRoot` is explicitly enabled.
- Every edit asks `ctx.permission.assert` before writing.
- Never log file contents or secrets.

## Security

- Plugins run unsandboxed. Treat every path and patch as untrusted input.
- Reject `..` escapes, symlinks, and case-collision targets.
- Do not add outbound network calls without timeouts, size limits, and redirect
  policy.

## Coverage and lint

- Coverage floor is 70% for statements, branches, functions, and lines.
- Zero lint warnings. No inline `eslint-disable` comments.
- Run `npm run format:check` before finishing.

## Dependencies

- Install with npm, not by hand.
- Use the latest release that satisfies peer dependencies. TypeScript stays on
  6.x until `typescript-eslint` widens its peer range.
- Keep `package-lock.json` committed.

## Commits

Conventional Commits, one logical change per commit. Never commit without
explicit permission from the repository owner.

# opencode-pocketknife

OpenCode V2 plugin that exposes a collection of pocketknife tools. The first
tool is `pk_apply_patch`, a model-gated replacement for the native `patch`
tool with configurable result styles.

Full contract documentation is in [docs/README.md](docs/README.md).

## Install

```jsonc
{
  "plugins": [
    {
      "package": "opencode-pocketknife",
      "options": {
        "models": [
          {
            "matches": "deepseek",
            "applyPatch": {
              "resultStyle": "diff",
            },
          },
        ],
        "applyPatch": {
          "hideNative": ["patch", "apply_patch", "edit", "write"],
        },
      },
    },
  ],
}
```

For local development:

```jsonc
{
  "plugins": [
    {
      "package": "/absolute/path/to/opencode-pocketknife",
      "options": {},
    },
  ],
}
```

Build first with `npm run build`.

## Defaults

- Only models matching `deepseek.*v4` or `deepseek.*flash-latest` receive `pk_apply_patch` by default.
- Models that receive it lose native `patch`, `apply_patch`, `edit`, and
  `write` for that request.
- Other models keep their native editing tools.
- Result style defaults to `diff`.
- Paths outside the session directory are rejected.

## Options

| Option                        | Type                              | Default                                                      | Meaning                                    |
| ----------------------------- | --------------------------------- | ------------------------------------------------------------ | ------------------------------------------ |
| `models`                      | `ModelRule[]`                     | one rule matching `deepseek.*v4` or `deepseek.*flash-latest` | Ordered model rules                        |
| `excludeModels`               | `string[]`                        | `[]`                                                         | Regex deny list                            |
| `applyPatch.hideNative`       | `string[]`                        | `["patch", "apply_patch", "edit", "write"]`                  | Native tools hidden for matching models    |
| `applyPatch.resultStyle`      | `"summary" \| "counts" \| "diff"` | `"diff"`                                                     | Success text format                        |
| `applyPatch.allowOutsideRoot` | `boolean`                         | `false`                                                      | Permit paths outside the session directory |
| `applyPatch.maxDiffLines`     | positive integer                  | `200`                                                        | Maximum diff body lines                    |
| `applyPatch.maxDiffChars`     | positive integer                  | `12000`                                                      | Maximum diff characters                    |

`matches` and `excludeModels` values are case-insensitive regular expressions.
See [docs/configuration.md](docs/configuration.md) for rule precedence and
overrides.

## Patch format

```text
*** Begin Patch
*** Add File: hello.txt
+Hello world
*** Update File: src/app.ts
@@ function greet()
-old
+new
*** Delete File: obsolete.txt
*** End Patch
```

Supported operations: add, delete, update, and `*** Move to:`.

## Development

```sh
npm install
npm run ci
```

`npm run ci` runs `bin/ci.sh`. The repository has no PowerShell or batch
scripts; shell scripts are Bash with LF line endings.

TypeScript is pinned to 6.x because `typescript-eslint` still requires
`<6.1`. ESLint and the other dev tools use their latest releases.

## Dependency advisory

`npm audit` reports transitive advisories under `@opencode/plugin`'s install
tooling (`cross-spawn`, `glob`, `minimatch`, `tar`). They are not reachable
from `pk_apply_patch` and upstream has no fixed release yet. Recheck after each
`@opencode/plugin` update.

## License

MIT

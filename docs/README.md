# opencode-pocketknife documentation

`opencode-pocketknife` is an OpenCode V2 plugin. It registers the
`pk_apply_patch` tool and controls which models receive it. For matching models,
the plugin hides the native editing tools and exposes `pk_apply_patch` instead.

This directory defines the supported contract:

- what the plugin configuration looks like
- which models receive the tool
- the exact patch input grammar
- the exact tool result and rendered output
- path, permission, and filesystem behavior
- known limitations

## Documents

| Document                             | Contents                                                    |
| ------------------------------------ | ----------------------------------------------------------- |
| [configuration.md](configuration.md) | Plugin entry, options, defaults, model gating               |
| [patch-format.md](patch-format.md)   | Complete patch input grammar and matching rules             |
| [tool-contract.md](tool-contract.md) | Tool input schema, result object, rendered output, errors   |
| [behavior.md](behavior.md)           | Execution pipeline, paths, permissions, writes, limitations |
| [locking.md](locking.md)             | Granular multi-file locking and lock-state reads            |

## Quick configuration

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

The default model rule matches the case-insensitive regexes `deepseek.*v4` and
`deepseek.*flash-latest`.

## Tool summary

| Item                        | Value                                            |
| --------------------------- | ------------------------------------------------ |
| Plugin id                   | `opencode-pocketknife`                           |
| Tool name                   | `pk_apply_patch`                                 |
| Input                       | Freeform patch text, or `{ "patchText": "..." }` |
| Result content              | `summary`, `counts`, or `diff` text              |
| Result metadata             | `{ "files": FileResult[] }`                      |
| Default result style        | `diff`                                           |
| Default native tools hidden | `patch`, `apply_patch`, `edit`, `write`          |

## Validation

Run the full contract check with:

```sh
npm run ci
```

The documentation examples are also exercised by
`test/documented-examples.test.ts`, so changes to the input grammar or output
format fail the test suite until the documentation and tests are updated
together.

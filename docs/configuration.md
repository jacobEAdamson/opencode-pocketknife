# Configuration

The plugin is configured through the OpenCode `plugins` array. A plugin entry
can be a package string or an object with `package` and `options`.

## Package entry

```jsonc
{
  "plugins": ["opencode-pocketknife"],
}
```

This uses every default.

## Object entry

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
              "resultStyle": "summary",
              "maxDiffLines": 40,
              "maxDiffChars": 4000,
            },
          },
          {
            "matches": ["deepseek-v4", "deepseek-v4-flash"],
            "applyPatch": {
              "resultStyle": "diff",
              "maxDiffLines": 200,
              "maxDiffChars": 12000,
            },
          },
          {
            "matches": "deepseek-v3",
            "enabled": false,
          },
        ],
        "applyPatch": {
          "hideNative": ["patch", "apply_patch", "edit", "write"],
          "allowOutsideRoot": false,
        },
      },
    },
  ],
}
```

OpenCode passes `options` to the plugin unchanged. Unknown keys are ignored.

## Local development entry

```jsonc
{
  "plugins": [
    {
      "package": "C:/absolute/path/to/opencode-pocketknife",
      "options": {},
    },
  ],
}
```

Build the package first:

```sh
npm run build
```

OpenCode loads the package entry point from `dist/index.js`.

## Options

### Base `applyPatch`

The base config applies to every matching model. A model rule may override any
field.

| Option             | Type                              | Default                                     | Meaning                                          |
| ------------------ | --------------------------------- | ------------------------------------------- | ------------------------------------------------ |
| `hideNative`       | `string[]`                        | `["patch", "apply_patch", "edit", "write"]` | Native tools removed for matching models         |
| `resultStyle`      | `"summary" \| "counts" \| "diff"` | `"diff"`                                    | Success text format                              |
| `allowOutsideRoot` | `boolean`                         | `false`                                     | Permit patch paths outside the session directory |
| `maxDiffLines`     | positive integer                  | `200`                                       | Maximum lines in a rendered diff body            |
| `maxDiffChars`     | positive integer                  | `12000`                                     | Maximum characters in a rendered diff body       |

### `models`

`models` is an ordered array of rules.

| Field        | Type                 | Required | Meaning                                |
| ------------ | -------------------- | -------- | -------------------------------------- |
| `matches`    | `string \| string[]` | yes      | Model regex or regexes                 |
| `enabled`    | `boolean`            | no       | Enables or disables the rule           |
| `applyPatch` | object               | no       | Per-rule overrides for the base config |

`matches` values are case-insensitive JavaScript regular expressions. They are
unanchored unless you add `^` and `$`. A value like `deepseek` matches any model
key containing `deepseek`.

Matching uses this key:

```text
${providerID}/${modelID}
```

Examples:

```text
openrouter/deepseek/deepseek-v4
openai/gpt-5
```

### `excludeModels`

Optional top-level deny list:

```jsonc
{
  "excludeModels": ["deepseek-v3"],
}
```

Exclusions are checked before model rules and always win.

## Precedence

Rules are evaluated in order. Every matching rule merges over the previous
result:

```text
base applyPatch
  then matching rule 1 overrides
  then matching rule 2 overrides
  then matching rule 3 overrides
```

Later fields win. A matching rule with `enabled: false` disables the tool. A
later enabled rule can turn it back on.

A model that matches no rule does not receive `pk_apply_patch`.

## Examples

All DeepSeek models get a short summary. DeepSeek V4 gets a full diff.
DeepSeek V3 is disabled.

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
              "resultStyle": "summary",
              "maxDiffLines": 40,
            },
          },
          {
            "matches": "deepseek-v4",
            "applyPatch": {
              "resultStyle": "diff",
              "maxDiffLines": 200,
            },
          },
          {
            "matches": "deepseek-v3",
            "enabled": false,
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

Only OpenRouter models, except DeepSeek:

```jsonc
{
  "plugins": [
    {
      "package": "opencode-pocketknife",
      "options": {
        "models": [{ "matches": "openrouter" }],
        "excludeModels": ["deepseek"],
      },
    },
  ],
}
```

Disable the tool everywhere:

```jsonc
{
  "plugins": [
    {
      "package": "opencode-pocketknife",
      "options": {
        "models": [],
      },
    },
  ],
}
```

## Legacy form

The old flat allow list still works:

```jsonc
{
  "plugins": [
    {
      "package": "opencode-pocketknife",
      "options": {
        "applyPatch": {
          "models": ["deepseek.*v4", "deepseek.*flash-latest"],
          "excludeModels": ["deepseek-v3"],
          "resultStyle": "diff",
        },
      },
    },
  ],
}
```

When `models` is absent, `applyPatch.models` becomes one enabled rule. When
`excludeModels` is absent, `applyPatch.excludeModels` is used. Legacy values
are also regular expressions. New configs should use the root `models` and
`excludeModels` keys.

## Native tool hiding

The effective `hideNative` list is applied per request. A model rule can override
it. The tool `pk_apply_patch` is never removed by `hideNative`.

For non-matching models, `pk_apply_patch` is removed from the request's direct
tool map and native tools are left untouched. The tool is registered with
`codemode: false`, so it stays on the provider's native tool list and is not
exposed through the Code Mode catalog. Calls are also rejected with
`pk_apply_patch is not enabled for this model`.

OpenCode V2 uses `patch` as its native patch tool. `apply_patch` is included for
compatibility with older or forked tool names. `edit` and `write` are hidden
when they exist.

## Result styles

`summary`:

```text
Success. Updated the following files:
A src/new.ts
```

`counts`:

```text
Success. Updated the following files:
A src/new.ts (+2 -0)
```

`diff`:

```text
Success. Updated the following files:
A src/new.ts (+2 -0)
@@ -0,0 +1,2 @@
+export const x = 1;
+export const y = 2;
```

`maxDiffLines` and `maxDiffChars` only affect `diff`.

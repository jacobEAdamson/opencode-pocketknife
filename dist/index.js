// src/index.ts
import { Plugin } from "@opencode/plugin";

// src/gating.ts
var regexCache = /* @__PURE__ */ new Map();
function regexMatches(pattern, key) {
  let regex = regexCache.get(pattern);
  if (!regex) {
    regex = new RegExp(pattern, "i");
    regexCache.set(pattern, regex);
  }
  return regex.test(key);
}
function resolveModelOptions(model, options) {
  const key = `${model.providerID}/${model.id}`;
  if (options.excludeModels.some((pattern) => regexMatches(pattern, key))) {
    return void 0;
  }
  let resolved;
  for (const rule of options.models) {
    if (!rule.matches.some((pattern) => regexMatches(pattern, key))) continue;
    resolved = rule.enabled ? { ...resolved ?? options.applyPatch, ...rule.applyPatch } : void 0;
  }
  return resolved;
}
function isModelEnabled(model, options) {
  return resolveModelOptions(model, options) !== void 0;
}

// src/options.ts
var DEFAULT_APPLY_PATCH_OPTIONS = {
  hideNative: ["patch", "apply_patch", "edit", "write"],
  resultStyle: "diff",
  allowOutsideRoot: false,
  maxDiffLines: 200,
  maxDiffChars: 12e3
};
var DEFAULT_MODEL_MATCHES = ["deepseek.*v4", "deepseek.*flash-latest"];
var RESULT_STYLES = ["summary", "counts", "diff"];
function record(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value : {};
}
function stringArray(value, name) {
  if (value === void 0) return void 0;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`${name} must be an array of strings`);
  }
  return value;
}
function regexValue(value, name) {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`${name} must not contain an empty match`);
  try {
    new RegExp(trimmed, "i");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`${name} must be a valid regular expression: ${detail}`, {
      cause: error
    });
  }
  return trimmed;
}
function matchesValue(value, name) {
  if (typeof value === "string") return [regexValue(value, name)];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`${name} must be a string or an array of strings`);
  }
  return value.map((item) => regexValue(item, name));
}
function positiveInteger(value, name) {
  if (value === void 0) return void 0;
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}
function booleanValue(value, name) {
  if (value === void 0) return void 0;
  if (typeof value !== "boolean") throw new Error(`${name} must be a boolean`);
  return value;
}
function resultStyle(value, name) {
  if (value === void 0) return void 0;
  if (typeof value !== "string" || !RESULT_STYLES.includes(value)) {
    throw new Error(`${name} must be one of ${RESULT_STYLES.join(", ")}`);
  }
  return value;
}
function parseOverrides(raw, name) {
  const value = record(raw);
  return {
    ...value.hideNative === void 0 ? {} : { hideNative: stringArray(value.hideNative, `${name}.hideNative`) },
    ...value.resultStyle === void 0 ? {} : { resultStyle: resultStyle(value.resultStyle, `${name}.resultStyle`) },
    ...value.allowOutsideRoot === void 0 ? {} : {
      allowOutsideRoot: booleanValue(value.allowOutsideRoot, `${name}.allowOutsideRoot`)
    },
    ...value.maxDiffLines === void 0 ? {} : { maxDiffLines: positiveInteger(value.maxDiffLines, `${name}.maxDiffLines`) },
    ...value.maxDiffChars === void 0 ? {} : { maxDiffChars: positiveInteger(value.maxDiffChars, `${name}.maxDiffChars`) }
  };
}
function parseRule(raw, index) {
  if (typeof raw === "string") {
    return {
      matches: matchesValue(raw, `models[${index}].matches`),
      enabled: true,
      applyPatch: {}
    };
  }
  const value = record(raw);
  return {
    matches: matchesValue(value.matches, `models[${index}].matches`),
    enabled: booleanValue(value.enabled, `models[${index}].enabled`) ?? true,
    applyPatch: parseOverrides(value.applyPatch, `models[${index}].applyPatch`)
  };
}
function parseOptions(raw) {
  const root = record(raw);
  const apply = record(root.applyPatch);
  const rootModels = root.models;
  const rootExclude = stringArray(root.excludeModels, "excludeModels");
  const legacyExclude = stringArray(apply.excludeModels, "applyPatch.excludeModels");
  const models = rootModels === void 0 ? [
    {
      matches: matchesValue(
        stringArray(apply.models, "applyPatch.models") ?? DEFAULT_MODEL_MATCHES,
        "applyPatch.models"
      ),
      enabled: true,
      applyPatch: {}
    }
  ] : Array.isArray(rootModels) ? rootModels.map(parseRule) : (() => {
    throw new Error("models must be an array");
  })();
  return {
    applyPatch: {
      hideNative: stringArray(apply.hideNative, "applyPatch.hideNative") ?? DEFAULT_APPLY_PATCH_OPTIONS.hideNative,
      resultStyle: resultStyle(apply.resultStyle, "applyPatch.resultStyle") ?? DEFAULT_APPLY_PATCH_OPTIONS.resultStyle,
      allowOutsideRoot: booleanValue(apply.allowOutsideRoot, "applyPatch.allowOutsideRoot") ?? DEFAULT_APPLY_PATCH_OPTIONS.allowOutsideRoot,
      maxDiffLines: positiveInteger(apply.maxDiffLines, "applyPatch.maxDiffLines") ?? DEFAULT_APPLY_PATCH_OPTIONS.maxDiffLines,
      maxDiffChars: positiveInteger(apply.maxDiffChars, "applyPatch.maxDiffChars") ?? DEFAULT_APPLY_PATCH_OPTIONS.maxDiffChars
    },
    models,
    excludeModels: matchesValue(
      rootExclude ?? legacyExclude ?? [],
      rootExclude === void 0 ? "applyPatch.excludeModels" : "excludeModels"
    )
  };
}

// src/tools/apply-patch/apply.ts
import {
  chmod,
  mkdir,
  readFile,
  realpath as realpath2,
  rename,
  stat,
  unlink,
  writeFile
} from "node:fs/promises";
import path2 from "node:path";
import { TextDecoder } from "node:util";

// node_modules/diff/libesm/diff/base.js
var Diff = class {
  diff(oldStr, newStr, options = {}) {
    let callback;
    if (typeof options === "function") {
      callback = options;
      options = {};
    } else if ("callback" in options) {
      callback = options.callback;
    }
    const oldString = this.castInput(oldStr, options);
    const newString = this.castInput(newStr, options);
    const oldTokens = this.removeEmpty(this.tokenize(oldString, options));
    const newTokens = this.removeEmpty(this.tokenize(newString, options));
    return this.diffWithOptionsObj(oldTokens, newTokens, options, callback);
  }
  diffWithOptionsObj(oldTokens, newTokens, options, callback) {
    var _a;
    const done = (value) => {
      value = this.postProcess(value, options);
      if (callback) {
        setTimeout(function() {
          callback(value);
        }, 0);
        return void 0;
      } else {
        return value;
      }
    };
    const newLen = newTokens.length, oldLen = oldTokens.length;
    let editLength = 1;
    let maxEditLength = newLen + oldLen;
    if (options.maxEditLength != null) {
      maxEditLength = Math.min(maxEditLength, options.maxEditLength);
    }
    const maxExecutionTime = (_a = options.timeout) !== null && _a !== void 0 ? _a : Infinity;
    const abortAfterTimestamp = Date.now() + maxExecutionTime;
    const bestPath = [{ oldPos: -1, lastComponent: void 0 }];
    let newPos = this.extractCommon(bestPath[0], newTokens, oldTokens, 0, options);
    if (bestPath[0].oldPos + 1 >= oldLen && newPos + 1 >= newLen) {
      return done(this.buildValues(bestPath[0].lastComponent, newTokens, oldTokens));
    }
    let minDiagonalToConsider = -Infinity, maxDiagonalToConsider = Infinity;
    const execEditLength = () => {
      for (let diagonalPath = Math.max(minDiagonalToConsider, -editLength); diagonalPath <= Math.min(maxDiagonalToConsider, editLength); diagonalPath += 2) {
        let basePath;
        const removePath = bestPath[diagonalPath - 1], addPath = bestPath[diagonalPath + 1];
        if (removePath) {
          bestPath[diagonalPath - 1] = void 0;
        }
        let canAdd = false;
        if (addPath) {
          const addPathNewPos = addPath.oldPos - diagonalPath;
          canAdd = addPath && 0 <= addPathNewPos && addPathNewPos < newLen;
        }
        const canRemove = removePath && removePath.oldPos + 1 < oldLen;
        if (!canAdd && !canRemove) {
          bestPath[diagonalPath] = void 0;
          continue;
        }
        if (!canRemove || canAdd && removePath.oldPos < addPath.oldPos) {
          basePath = this.addToPath(addPath, true, false, 0, options);
        } else {
          basePath = this.addToPath(removePath, false, true, 1, options);
        }
        newPos = this.extractCommon(basePath, newTokens, oldTokens, diagonalPath, options);
        if (basePath.oldPos + 1 >= oldLen && newPos + 1 >= newLen) {
          return done(this.buildValues(basePath.lastComponent, newTokens, oldTokens)) || true;
        } else {
          bestPath[diagonalPath] = basePath;
          if (basePath.oldPos + 1 >= oldLen) {
            maxDiagonalToConsider = Math.min(maxDiagonalToConsider, diagonalPath - 1);
          }
          if (newPos + 1 >= newLen) {
            minDiagonalToConsider = Math.max(minDiagonalToConsider, diagonalPath + 1);
          }
        }
      }
      editLength++;
    };
    if (callback) {
      (function exec() {
        setTimeout(function() {
          if (editLength > maxEditLength || Date.now() > abortAfterTimestamp) {
            return callback(void 0);
          }
          if (!execEditLength()) {
            exec();
          }
        }, 0);
      })();
    } else {
      while (editLength <= maxEditLength && Date.now() <= abortAfterTimestamp) {
        const ret = execEditLength();
        if (ret) {
          return ret;
        }
      }
    }
  }
  addToPath(path3, added, removed, oldPosInc, options) {
    const last = path3.lastComponent;
    if (last && !options.oneChangePerToken && last.added === added && last.removed === removed) {
      return {
        oldPos: path3.oldPos + oldPosInc,
        lastComponent: { count: last.count + 1, added, removed, previousComponent: last.previousComponent }
      };
    } else {
      return {
        oldPos: path3.oldPos + oldPosInc,
        lastComponent: { count: 1, added, removed, previousComponent: last }
      };
    }
  }
  extractCommon(basePath, newTokens, oldTokens, diagonalPath, options) {
    const newLen = newTokens.length, oldLen = oldTokens.length;
    let oldPos = basePath.oldPos, newPos = oldPos - diagonalPath, commonCount = 0;
    while (newPos + 1 < newLen && oldPos + 1 < oldLen && this.equals(oldTokens[oldPos + 1], newTokens[newPos + 1], options)) {
      newPos++;
      oldPos++;
      commonCount++;
      if (options.oneChangePerToken) {
        basePath.lastComponent = { count: 1, previousComponent: basePath.lastComponent, added: false, removed: false };
      }
    }
    if (commonCount && !options.oneChangePerToken) {
      basePath.lastComponent = { count: commonCount, previousComponent: basePath.lastComponent, added: false, removed: false };
    }
    basePath.oldPos = oldPos;
    return newPos;
  }
  equals(left, right, options) {
    if (options.comparator) {
      return options.comparator(left, right);
    } else {
      return left === right || !!options.ignoreCase && left.toLowerCase() === right.toLowerCase();
    }
  }
  removeEmpty(array) {
    const ret = [];
    for (let i = 0; i < array.length; i++) {
      if (array[i]) {
        ret.push(array[i]);
      }
    }
    return ret;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  castInput(value, options) {
    return value;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  tokenize(value, options) {
    return Array.from(value);
  }
  join(chars) {
    return chars.join("");
  }
  postProcess(changeObjects, options) {
    return changeObjects;
  }
  get useLongestToken() {
    return false;
  }
  buildValues(lastComponent, newTokens, oldTokens) {
    const components = [];
    let nextComponent;
    while (lastComponent) {
      components.push(lastComponent);
      nextComponent = lastComponent.previousComponent;
      delete lastComponent.previousComponent;
      lastComponent = nextComponent;
    }
    components.reverse();
    const componentLen = components.length;
    let componentPos = 0, newPos = 0, oldPos = 0;
    for (; componentPos < componentLen; componentPos++) {
      const component = components[componentPos];
      if (!component.removed) {
        if (!component.added && this.useLongestToken) {
          let value = newTokens.slice(newPos, newPos + component.count);
          value = value.map(function(value2, i) {
            const oldValue = oldTokens[oldPos + i];
            return oldValue.length > value2.length ? oldValue : value2;
          });
          component.value = this.join(value);
        } else {
          component.value = this.join(newTokens.slice(newPos, newPos + component.count));
        }
        newPos += component.count;
        if (!component.added) {
          oldPos += component.count;
        }
      } else {
        component.value = this.join(oldTokens.slice(oldPos, oldPos + component.count));
        oldPos += component.count;
      }
    }
    return components;
  }
};

// node_modules/diff/libesm/diff/line.js
var LineDiff = class extends Diff {
  constructor() {
    super(...arguments);
    this.tokenize = tokenize;
  }
  equals(left, right, options) {
    if (options.ignoreWhitespace) {
      if (!options.newlineIsToken || !left.includes("\n")) {
        left = left.trim();
      }
      if (!options.newlineIsToken || !right.includes("\n")) {
        right = right.trim();
      }
    } else if (options.ignoreNewlineAtEof && !options.newlineIsToken) {
      if (left.endsWith("\n")) {
        left = left.slice(0, -1);
      }
      if (right.endsWith("\n")) {
        right = right.slice(0, -1);
      }
    }
    return super.equals(left, right, options);
  }
};
var lineDiff = new LineDiff();
function diffLines(oldStr, newStr, options) {
  return lineDiff.diff(oldStr, newStr, options);
}
function tokenize(value, options) {
  if (options.stripTrailingCr) {
    value = value.replace(/\r\n/g, "\n");
  }
  const retLines = [], linesAndNewlines = value.split(/(\n|\r\n)/);
  if (!linesAndNewlines[linesAndNewlines.length - 1]) {
    linesAndNewlines.pop();
  }
  for (let i = 0; i < linesAndNewlines.length; i++) {
    const line = linesAndNewlines[i];
    if (i % 2 && !options.newlineIsToken) {
      retLines[retLines.length - 1] += line;
    } else {
      retLines.push(line);
    }
  }
  return retLines;
}

// node_modules/diff/libesm/patch/create.js
function needsQuoting(s) {
  for (let i = 0; i < s.length; i++) {
    if (s[i] < " " || s[i] > "~" || s[i] === '"' || s[i] === "\\") {
      return true;
    }
  }
  return false;
}
function quoteFileNameIfNeeded(s) {
  if (!needsQuoting(s)) {
    return s;
  }
  let result = '"';
  const bytes = new TextEncoder().encode(s);
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b === 7) {
      result += "\\a";
    } else if (b === 8) {
      result += "\\b";
    } else if (b === 9) {
      result += "\\t";
    } else if (b === 10) {
      result += "\\n";
    } else if (b === 11) {
      result += "\\v";
    } else if (b === 12) {
      result += "\\f";
    } else if (b === 13) {
      result += "\\r";
    } else if (b === 34) {
      result += '\\"';
    } else if (b === 92) {
      result += "\\\\";
    } else if (b >= 32 && b <= 126) {
      result += String.fromCharCode(b);
    } else {
      result += "\\" + b.toString(8).padStart(3, "0");
    }
    i++;
  }
  result += '"';
  return result;
}
var INCLUDE_HEADERS = {
  includeIndex: true,
  includeUnderline: true,
  includeFileHeaders: true
};
function structuredPatch(oldFileName, newFileName, oldStr, newStr, oldHeader, newHeader, options) {
  let optionsObj;
  if (!options) {
    optionsObj = {};
  } else if (typeof options === "function") {
    optionsObj = { callback: options };
  } else {
    optionsObj = options;
  }
  if (typeof optionsObj.context === "undefined") {
    optionsObj.context = 4;
  }
  const context = optionsObj.context;
  if (optionsObj.newlineIsToken) {
    throw new Error("newlineIsToken may not be used with patch-generation functions, only with diffing functions");
  }
  if (!optionsObj.callback) {
    return diffLinesResultToPatch(diffLines(oldStr, newStr, optionsObj));
  } else {
    const { callback } = optionsObj;
    diffLines(oldStr, newStr, Object.assign(Object.assign({}, optionsObj), { callback: (diff) => {
      const patch = diffLinesResultToPatch(diff);
      callback(patch);
    } }));
  }
  function diffLinesResultToPatch(diff) {
    if (!diff) {
      return;
    }
    diff.push({ value: "", lines: [] });
    function contextLines(lines) {
      return lines.map(function(entry) {
        return " " + entry;
      });
    }
    const hunks = [];
    let oldRangeStart = 0, newRangeStart = 0, curRange = [], oldLine = 1, newLine = 1;
    for (let i = 0; i < diff.length; i++) {
      const current = diff[i], lines = current.lines || splitLines(current.value);
      current.lines = lines;
      if (current.added || current.removed) {
        if (!oldRangeStart) {
          const prev = diff[i - 1];
          oldRangeStart = oldLine;
          newRangeStart = newLine;
          if (prev) {
            curRange = context > 0 ? contextLines(prev.lines.slice(-context)) : [];
            oldRangeStart -= curRange.length;
            newRangeStart -= curRange.length;
          }
        }
        for (const line of lines) {
          curRange.push((current.added ? "+" : "-") + line);
        }
        if (current.added) {
          newLine += lines.length;
        } else {
          oldLine += lines.length;
        }
      } else {
        if (oldRangeStart) {
          if (lines.length <= context * 2 && i < diff.length - 2) {
            for (const line of contextLines(lines)) {
              curRange.push(line);
            }
          } else {
            const contextSize = Math.min(lines.length, context);
            for (const line of contextLines(lines.slice(0, contextSize))) {
              curRange.push(line);
            }
            const hunk = {
              oldStart: oldRangeStart,
              oldLines: oldLine - oldRangeStart + contextSize,
              newStart: newRangeStart,
              newLines: newLine - newRangeStart + contextSize,
              lines: curRange
            };
            hunks.push(hunk);
            oldRangeStart = 0;
            newRangeStart = 0;
            curRange = [];
          }
        }
        oldLine += lines.length;
        newLine += lines.length;
      }
    }
    for (const hunk of hunks) {
      for (let i = 0; i < hunk.lines.length; i++) {
        if (hunk.lines[i].endsWith("\n")) {
          hunk.lines[i] = hunk.lines[i].slice(0, -1);
        } else {
          hunk.lines.splice(i + 1, 0, "\\ No newline at end of file");
          i++;
        }
      }
    }
    return {
      oldFileName,
      newFileName,
      oldHeader,
      newHeader,
      hunks
    };
  }
}
function formatPatch(patch, headerOptions) {
  var _a, _b, _c, _d, _e, _f;
  if (!headerOptions) {
    headerOptions = INCLUDE_HEADERS;
  }
  if (Array.isArray(patch)) {
    if (patch.length > 1 && !headerOptions.includeFileHeaders && !patch.every((p) => p.isGit)) {
      throw new Error("Cannot omit file headers on a multi-file patch. (The result would be unparseable; how would a tool trying to apply the patch know which changes are to which file?)");
    }
    return patch.map((p) => formatPatch(p, headerOptions)).join("\n");
  }
  const ret = [];
  if (patch.isGit) {
    headerOptions = INCLUDE_HEADERS;
    if (!patch.oldFileName) {
      throw new Error("oldFileName must be specified for Git patches");
    }
    if (!patch.newFileName) {
      throw new Error("newFileName must be specified for Git patches");
    }
    let gitOldName = patch.oldFileName;
    let gitNewName = patch.newFileName;
    if (patch.isCreate && gitOldName === "/dev/null") {
      gitOldName = gitNewName.replace(/^b\//, "a/");
    } else if (patch.isDelete && gitNewName === "/dev/null") {
      gitNewName = gitOldName.replace(/^a\//, "b/");
    }
    ret.push("diff --git " + quoteFileNameIfNeeded(gitOldName) + " " + quoteFileNameIfNeeded(gitNewName));
    if (patch.isDelete) {
      ret.push("deleted file mode " + ((_a = patch.oldMode) !== null && _a !== void 0 ? _a : "100644"));
    }
    if (patch.isCreate) {
      ret.push("new file mode " + ((_b = patch.newMode) !== null && _b !== void 0 ? _b : "100644"));
    }
    if (patch.oldMode && patch.newMode && !patch.isDelete && !patch.isCreate) {
      ret.push("old mode " + patch.oldMode);
      ret.push("new mode " + patch.newMode);
    }
    if (patch.isRename) {
      ret.push("rename from " + quoteFileNameIfNeeded(((_c = patch.oldFileName) !== null && _c !== void 0 ? _c : "").replace(/^a\//, "")));
      ret.push("rename to " + quoteFileNameIfNeeded(((_d = patch.newFileName) !== null && _d !== void 0 ? _d : "").replace(/^b\//, "")));
    }
    if (patch.isCopy) {
      ret.push("copy from " + quoteFileNameIfNeeded(((_e = patch.oldFileName) !== null && _e !== void 0 ? _e : "").replace(/^a\//, "")));
      ret.push("copy to " + quoteFileNameIfNeeded(((_f = patch.newFileName) !== null && _f !== void 0 ? _f : "").replace(/^b\//, "")));
    }
  } else {
    if (headerOptions.includeIndex && patch.oldFileName == patch.newFileName && patch.oldFileName !== void 0) {
      ret.push("Index: " + patch.oldFileName);
    }
    if (headerOptions.includeUnderline) {
      ret.push("===================================================================");
    }
  }
  const hasHunks = patch.hunks.length > 0;
  if (headerOptions.includeFileHeaders && patch.oldFileName !== void 0 && patch.newFileName !== void 0 && (!patch.isGit || hasHunks)) {
    ret.push("--- " + quoteFileNameIfNeeded(patch.oldFileName) + (patch.oldHeader ? "	" + patch.oldHeader : ""));
    ret.push("+++ " + quoteFileNameIfNeeded(patch.newFileName) + (patch.newHeader ? "	" + patch.newHeader : ""));
  }
  for (let i = 0; i < patch.hunks.length; i++) {
    const hunk = patch.hunks[i];
    const oldStart = hunk.oldLines === 0 ? hunk.oldStart - 1 : hunk.oldStart;
    const newStart = hunk.newLines === 0 ? hunk.newStart - 1 : hunk.newStart;
    ret.push("@@ -" + oldStart + "," + hunk.oldLines + " +" + newStart + "," + hunk.newLines + " @@");
    for (const line of hunk.lines) {
      ret.push(line);
    }
  }
  return ret.join("\n") + "\n";
}
function createTwoFilesPatch(oldFileName, newFileName, oldStr, newStr, oldHeader, newHeader, options) {
  if (typeof options === "function") {
    options = { callback: options };
  }
  if (!(options === null || options === void 0 ? void 0 : options.callback)) {
    const patchObj = structuredPatch(oldFileName, newFileName, oldStr, newStr, oldHeader, newHeader, options);
    if (!patchObj) {
      return;
    }
    return formatPatch(patchObj, options === null || options === void 0 ? void 0 : options.headerOptions);
  } else {
    const { callback } = options;
    structuredPatch(oldFileName, newFileName, oldStr, newStr, oldHeader, newHeader, Object.assign(Object.assign({}, options), { callback: (patchObj) => {
      if (!patchObj) {
        callback(void 0);
      } else {
        callback(formatPatch(patchObj, options.headerOptions));
      }
    } }));
  }
}
function splitLines(text) {
  const hasTrailingNl = text.endsWith("\n");
  const result = text.split("\n").map((line) => line + "\n");
  if (hasTrailingNl) {
    result.pop();
  } else {
    result.push(result.pop().slice(0, -1));
  }
  return result;
}

// src/tools/apply-patch/locks.ts
var LockManager = class {
  #locked = /* @__PURE__ */ new Map();
  #queue = [];
  #nextOwner = 1;
  acquire(paths, label) {
    const keys = [...new Set(paths)].sort();
    if (this.#free(keys)) return Promise.resolve(this.#grant(keys, label));
    return new Promise((resolve) => {
      this.#queue.push({ keys, ...label === void 0 ? {} : { label }, resolve });
    });
  }
  async run(paths, fn, label) {
    const handle = await this.acquire(paths, label);
    try {
      return await fn();
    } finally {
      handle.release();
    }
  }
  snapshot(paths) {
    if (paths === void 0) return new Map(this.#locked);
    const result = /* @__PURE__ */ new Map();
    for (const key of paths) {
      const info = this.#locked.get(key);
      if (info) result.set(key, info);
    }
    return result;
  }
  locked(path3) {
    return this.#locked.has(path3);
  }
  get pending() {
    return this.#queue.length;
  }
  #free(keys) {
    return keys.every((key) => !this.#locked.has(key));
  }
  #grant(keys, label) {
    const id = this.#nextOwner++;
    const info = { owner: id, ...label === void 0 ? {} : { label } };
    for (const key of keys) this.#locked.set(key, info);
    let released = false;
    return {
      id,
      keys,
      release: () => {
        if (released) return;
        released = true;
        for (const key of keys) {
          if (this.#locked.get(key)?.owner === id) this.#locked.delete(key);
        }
        this.#drain();
      }
    };
  }
  #drain() {
    let index = 0;
    while (index < this.#queue.length) {
      const waiter = this.#queue[index];
      if (!waiter || !this.#free(waiter.keys)) {
        index++;
        continue;
      }
      this.#queue.splice(index, 1);
      waiter.resolve(this.#grant(waiter.keys, waiter.label));
    }
  }
};

// src/tools/apply-patch/patch.ts
var PatchError = class extends Error {
  name = "PatchError";
};
var PatchBoundaryError = class extends PatchError {
  constructor(boundary) {
    super(
      `The ${boundary} line of the patch must be '${boundary === "first" ? "*** Begin Patch" : "*** End Patch"}'`
    );
    this.boundary = boundary;
  }
  boundary;
};
var PatchHunkError = class extends PatchError {
  constructor(line, lineNumber, reason) {
    super(
      reason ? `Invalid hunk at line ${lineNumber}: ${reason}` : `Invalid hunk at line ${lineNumber}: '${line}' is not a valid hunk header. Valid hunk headers: '*** Add File: {path}', '*** Delete File: {path}', '*** Update File: {path}'`
    );
    this.line = line;
    this.lineNumber = lineNumber;
    this.reason = reason;
  }
  line;
  lineNumber;
  reason;
};
var lineAt = (lines, index) => lines[index] ?? "";
function parsePatch(patchText) {
  const lines = stripHeredoc(patchText.trim()).split("\n").map((line) => line.endsWith("\r") ? line.slice(0, -1) : line);
  const begin = lines[0]?.trim() === "*** Begin Patch" ? 0 : -1;
  const end = lines.at(-1)?.trim() === "*** End Patch" ? lines.length - 1 : -1;
  if (begin === -1) throw new PatchBoundaryError("first");
  if (end === -1 || begin >= end) throw new PatchBoundaryError("last");
  const hunks = [];
  let index = begin + 1;
  while (index < end) {
    const line = lineAt(lines, index);
    const header = line.trim();
    if (index === begin + 1 && header.startsWith("*** Environment ID:") && header.slice("*** Environment ID:".length).trim()) {
      index++;
      continue;
    }
    if (header.startsWith("*** Add File: ")) {
      const path3 = header.slice("*** Add File: ".length).trim();
      const parsed = parseAdd(lines, index + 1, end, path3);
      hunks.push({ type: "add", path: path3, contents: parsed.content });
      index = parsed.next;
      continue;
    }
    if (header.startsWith("*** Delete File: ")) {
      const path3 = header.slice("*** Delete File: ".length).trim();
      const next = lineAt(lines, index + 1).trim();
      if (index + 1 < end && next !== "" && !isBoundary(next)) {
        if (next.startsWith("*** ")) throw new PatchHunkError(next, index + 2);
        throw new PatchHunkError(
          next,
          index + 2,
          `Unexpected line after Delete File '${path3}': '${next}'. Delete hunks do not contain body lines`
        );
      }
      hunks.push({ type: "delete", path: path3 });
      index++;
      continue;
    }
    if (header.startsWith("*** Update File: ")) {
      const path3 = header.slice("*** Update File: ".length).trim();
      let next = index + 1;
      let movePath;
      while (lineAt(lines, next).trimEnd() === "*** End of File") next++;
      const move = lineAt(lines, next).trimEnd();
      if (move === "*** Move to:" || move.startsWith("*** Move to: ")) {
        movePath = move.slice("*** Move to: ".length).trim();
        if (!movePath) {
          throw new PatchHunkError(
            lineAt(lines, next).trim(),
            next + 1,
            `Move destination for '${path3}' must not be empty`
          );
        }
        next++;
      }
      const parsed = parseUpdate(lines, next, end, path3, index, movePath !== void 0);
      hunks.push(
        movePath ? { type: "update", path: path3, movePath, chunks: parsed.chunks } : { type: "update", path: path3, chunks: parsed.chunks }
      );
      index = parsed.next;
      continue;
    }
    throw new PatchHunkError(header, index + 1);
  }
  if (hunks.length === 0) throw new PatchError("patch rejected: empty patch");
  return hunks;
}
function deriveUpdate(path3, chunks, original) {
  const source = splitBom(original);
  const eol = detectEol(source.text);
  const lines = source.text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (line?.endsWith("\r")) lines[index] = line.slice(0, -1);
  }
  const replacements = computeReplacements(lines, path3, chunks);
  for (const [start, remove, insert] of replacements.reverse()) {
    lines.splice(start, remove, ...insert);
  }
  lines.push("");
  const next = splitBom(lines.join(eol));
  return { content: next.text, bom: source.bom || next.bom };
}
function detectEol(text) {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const lf = (text.match(/(?<!\r)\n/g) ?? []).length;
  return crlf > lf ? "\r\n" : "\n";
}
function joinBom(text, bom) {
  const stripped = splitBom(text).text;
  return bom ? `\uFEFF${stripped}` : stripped;
}
function splitBom(text) {
  const stripped = text.replace(/^\uFEFF+/, "");
  return { bom: stripped.length !== text.length, text: stripped };
}
function parseAdd(lines, start, end, path3) {
  const content = [];
  let index = start;
  while (index < end && !isBoundary(lineAt(lines, index).trim())) {
    const line = lineAt(lines, index);
    if (!line.startsWith("+")) {
      const trimmed = line.trim();
      throw new PatchHunkError(
        trimmed,
        index + 1,
        `Invalid Add File line for '${path3}': expected a line starting with '+', got '${trimmed}'`
      );
    }
    content.push(`${line.slice(1)}
`);
    index++;
  }
  return { content: content.join(""), next: index };
}
function parseUpdate(lines, start, end, path3, hunk, allowEmpty = false) {
  const chunks = [];
  let index = start;
  let afterEndOfFile = false;
  while (index < end) {
    const line = lineAt(lines, index);
    const updateLine = line.trimEnd();
    if (afterEndOfFile) {
      if (updateLine === "") {
        index++;
        continue;
      }
      if (updateLine === "@@" || updateLine.startsWith("@@ ")) afterEndOfFile = false;
      else if (isBoundary(updateLine)) break;
      else {
        throw new PatchHunkError(
          line,
          index + 1,
          `Expected update hunk to start with a @@ context marker, got: '${line}'`
        );
      }
    }
    if (updateLine === "*** End of File") {
      const chunk2 = chunks.at(-1);
      if (chunk2 && chunk2.oldLines.length === 0 && chunk2.newLines.length === 0) {
        throw new PatchHunkError(updateLine, index + 1, "Update hunk does not contain any lines");
      }
      if (chunk2) {
        chunk2.endOfFile = true;
        afterEndOfFile = true;
      }
      index++;
      continue;
    }
    if (isBoundary(updateLine)) break;
    if (updateLine === "@@" || updateLine.startsWith("@@ ")) {
      const previous = chunks.at(-1);
      if (previous && previous.oldLines.length === 0 && previous.newLines.length === 0) {
        throw new PatchHunkError(
          line,
          index + 1,
          `Unexpected line found in update hunk: '${line}'. Every line should start with ' ' (context line), '+' (added line), or '-' (removed line)`
        );
      }
      chunks.push({
        oldLines: [],
        newLines: [],
        ...updateLine === "@@" ? {} : { changeContext: updateLine.slice("@@ ".length) }
      });
      index++;
      continue;
    }
    if (chunks.length === 0) chunks.push({ oldLines: [], newLines: [] });
    const chunk = chunks.at(-1);
    if (!chunk) throw new PatchError(`Update file hunk for path '${path3}' is empty`);
    if (line === "") {
      chunk.oldLines.push("");
      chunk.newLines.push("");
      index++;
      continue;
    }
    if (line.startsWith(" ")) {
      chunk.oldLines.push(line.slice(1));
      chunk.newLines.push(line.slice(1));
      index++;
      continue;
    }
    if (line.startsWith("-")) {
      chunk.oldLines.push(line.slice(1));
      index++;
      continue;
    }
    if (line.startsWith("+")) {
      chunk.newLines.push(line.slice(1));
      index++;
      continue;
    }
    const populated = chunk.oldLines.length > 0 || chunk.newLines.length > 0;
    throw new PatchHunkError(
      line,
      index + 1,
      populated ? `Expected update hunk to start with a @@ context marker, got: '${line}'` : `Unexpected line found in update hunk: '${line}'. Every line should start with ' ' (context line), '+' (added line), or '-' (removed line)`
    );
  }
  if (chunks.length === 0) {
    if (allowEmpty) return { chunks: [], next: index };
    throw new PatchHunkError(
      lineAt(lines, hunk).trim(),
      hunk + 1,
      `Update file hunk for path '${path3}' is empty`
    );
  }
  const last = chunks.at(-1);
  if (last && last.oldLines.length === 0 && last.newLines.length === 0) {
    const line = lineAt(lines, index).trim();
    throw new PatchHunkError(
      line,
      index + 1,
      line === "*** End Patch" ? "Update hunk does not contain any lines" : `Unexpected line found in update hunk: '${line}'. Every line should start with ' ' (context line), '+' (added line), or '-' (removed line)`
    );
  }
  return { chunks, next: index };
}
function isBoundary(line) {
  return line === "*** End Patch" || line.startsWith("*** Add File: ") || line.startsWith("*** Delete File: ") || line.startsWith("*** Update File: ");
}
function computeReplacements(lines, path3, chunks) {
  const replacements = [];
  let lineIndex = 0;
  for (const chunk of chunks) {
    if (chunk.changeContext) {
      const context = seek(lines, [chunk.changeContext], lineIndex);
      if (context === -1) {
        throw new Error(`Failed to find context '${chunk.changeContext}' in ${path3}`);
      }
      lineIndex = context + 1;
    }
    if (chunk.oldLines.length === 0) {
      replacements.push([lines.length, 0, chunk.newLines]);
      continue;
    }
    let oldLines = chunk.oldLines;
    let newLines = chunk.newLines;
    let found = seek(lines, oldLines, lineIndex, chunk.endOfFile === true);
    if (found === -1 && oldLines.at(-1) === "") {
      oldLines = oldLines.slice(0, -1);
      if (newLines.at(-1) === "") newLines = newLines.slice(0, -1);
      found = seek(lines, oldLines, lineIndex, chunk.endOfFile === true);
    }
    if (found === -1 && chunk.oldLines.every((line) => line === "")) {
      const expected = chunk.oldLines.length === 1 ? "an expected blank line" : `${chunk.oldLines.length} consecutive blank lines`;
      throw new Error(`Failed to find ${expected} in ${path3}`);
    }
    if (found === -1) {
      throw new Error(`Failed to find expected lines in ${path3}:
${chunk.oldLines.join("\n")}`);
    }
    replacements.push([found, oldLines.length, newLines]);
    lineIndex = found + oldLines.length;
  }
  return replacements.sort((left, right) => left[0] - right[0]);
}
function seek(lines, pattern, start, eof = false) {
  if (pattern.length === 0) return -1;
  if (eof) {
    const offset = lines.length - pattern.length;
    if (offset < start) return -1;
    for (const compare of [exact, rstrip, trim, normalized]) {
      if (matches(lines, pattern, offset, compare)) return offset;
    }
    return -1;
  }
  for (const compare of [exact, rstrip, trim, normalized]) {
    for (let offset = start; offset <= lines.length - pattern.length; offset++) {
      if (matches(lines, pattern, offset, compare)) return offset;
    }
  }
  return -1;
}
function matches(lines, pattern, offset, compare) {
  return pattern.every((line, index) => compare(lineAt(lines, offset + index), line));
}
var exact = (left, right) => left === right;
var rstrip = (left, right) => left.trimEnd() === right.trimEnd();
var trim = (left, right) => left.trim() === right.trim();
var normalized = (left, right) => normalize(left.trim()) === normalize(right.trim());
var normalize = (value) => value.replace(/[‘’‚‛]/g, "'").replace(/[“”„‟]/g, '"').replace(/[‐‑‒–—―−]/g, "-").replace(/[\u00A0\u2002-\u200A\u202F\u205F\u3000]/g, " ");
function stripHeredoc(input) {
  return input.match(/^(?:cat\s+)?<<(['"]?)(\w+)\1\s*\n([\s\S]*?)\n\2\s*$/)?.[3] ?? input;
}

// src/tools/apply-patch/paths.ts
import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
function inside(root, target) {
  const relative = path.relative(root, target);
  return relative === "" || !relative.startsWith("..") && !path.isAbsolute(relative);
}
async function canonicalExistingAncestor(target) {
  let probe = target;
  while (true) {
    try {
      return await realpath(probe);
    } catch {
      const parent = path.dirname(probe);
      if (parent === probe) return probe;
      probe = parent;
    }
  }
}
async function resolveTargetPath(root, requested, allowOutsideRoot) {
  if (requested.trim() === "") throw new Error("patch path must not be empty");
  const canonicalRoot = await realpath(root);
  const absolute = path.resolve(canonicalRoot, requested);
  if (!allowOutsideRoot && !inside(canonicalRoot, absolute)) {
    throw new Error(`patch path is outside the allowed root: ${requested}`);
  }
  const ancestor = await canonicalExistingAncestor(absolute);
  if (!allowOutsideRoot && !inside(canonicalRoot, ancestor)) {
    throw new Error(`patch path resolves outside the allowed root: ${requested}`);
  }
  try {
    const info = await lstat(absolute);
    if (info.isSymbolicLink()) {
      throw new Error(`patch path is a symlink: ${requested}`);
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("patch path is a symlink")) {
      throw error;
    }
  }
  return absolute;
}
function displayPath(root, absolute) {
  const relative = path.relative(root, absolute);
  if (relative === "") return path.basename(absolute);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return absolute;
  return relative.split(path.sep).join("/");
}
async function isCaseInsensitive(root) {
  const canonical = await realpath(root);
  const parent = path.dirname(canonical);
  const base = path.basename(canonical);
  const swapped = [...base].map((char) => {
    const lower = char.toLowerCase();
    return char === lower ? char.toUpperCase() : lower;
  }).join("");
  if (swapped === base) return process.platform === "win32" || process.platform === "darwin";
  try {
    return await realpath(path.join(parent, swapped)) === canonical;
  } catch {
    return false;
  }
}

// src/tools/apply-patch/apply.ts
var isMissing = (error) => typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
async function readText(absolute) {
  let bytes;
  try {
    bytes = await readFile(absolute);
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
  if (bytes.includes(0)) return { binary: true };
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    const parsed = splitBom(text);
    return { binary: false, text: parsed.text, bom: parsed.bom };
  } catch {
    return { binary: true };
  }
}
async function snapshotPath(absolute, display) {
  const read = await readText(absolute);
  if (!read) return { absolute, display, existed: false };
  if (read.binary) throw new Error(`Failed to snapshot ${display}: binary file is not supported`);
  const info = await stat(absolute);
  return {
    absolute,
    display,
    existed: true,
    text: read.text,
    bom: read.bom,
    mode: info.mode & 4095
  };
}
async function rollback(snapshots) {
  const errors = [];
  for (const snapshot of [...snapshots].reverse()) {
    try {
      if (!snapshot.existed) {
        await unlink(snapshot.absolute).catch((error) => {
          if (!isMissing(error)) throw error;
        });
        continue;
      }
      await mkdir(path2.dirname(snapshot.absolute), { recursive: true });
      await writeFile(snapshot.absolute, joinBom(snapshot.text ?? "", snapshot.bom === true));
      if (snapshot.mode !== void 0) {
        await chmod(snapshot.absolute, snapshot.mode).catch(() => {
        });
      }
    } catch (error) {
      errors.push(`${snapshot.display}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return errors;
}
function makeFileResult(file, before, after, status) {
  const patch = structuredPatch(file, file, before, after, "", "", { context: 3 });
  let additions = 0;
  let deletions = 0;
  for (const hunk of patch.hunks) {
    for (const line of hunk.lines) {
      if (line.startsWith("+")) additions++;
      if (line.startsWith("-")) deletions++;
    }
  }
  return {
    file,
    status,
    additions,
    deletions,
    patch: createTwoFilesPatch(file, file, before, after, "", "", { context: 3 })
  };
}
var applyLocks = new LockManager();
async function lockKeyFor(absolute, pathKey) {
  try {
    return pathKey(await realpath2(absolute));
  } catch {
    const parent = path2.dirname(absolute);
    try {
      return pathKey(path2.join(await realpath2(parent), path2.basename(absolute)));
    } catch {
      return pathKey(absolute);
    }
  }
}
async function resolvePlan(input) {
  const root = await realpath2(input.root);
  const caseInsensitive = await isCaseInsensitive(root);
  const pathKey = (value) => caseInsensitive ? value.toLowerCase() : value;
  const resolved = /* @__PURE__ */ new Map();
  const lockKeys = /* @__PURE__ */ new Set();
  const hunks = [];
  const resolve = async (requested) => {
    const absolute = await resolveTargetPath(root, requested, input.allowOutsideRoot);
    const key = pathKey(absolute);
    const previous = resolved.get(key);
    if (previous !== void 0 && previous !== absolute) {
      throw new Error(
        `patch path case collision: '${previous}' and '${absolute}' name the same file`
      );
    }
    resolved.set(key, absolute);
    return absolute;
  };
  for (const hunk of parsePatch(input.patchText)) {
    const absolute = await resolve(hunk.path);
    lockKeys.add(await lockKeyFor(absolute, pathKey));
    if (hunk.type === "update" && hunk.movePath !== void 0) {
      const moveAbsolute = await resolve(hunk.movePath);
      lockKeys.add(await lockKeyFor(moveAbsolute, pathKey));
      hunks.push({ hunk, absolute, moveAbsolute });
      continue;
    }
    hunks.push({ hunk, absolute });
  }
  return { root, caseInsensitive, hunks, lockKeys: [...lockKeys].sort() };
}
async function applyPatch(input) {
  const plan = await resolvePlan(input);
  return applyLocks.run(
    plan.lockKeys,
    () => applyPlan(input, plan),
    `apply:${plan.lockKeys.length}`
  );
}
async function applyPlan(input, plan) {
  const { root, caseInsensitive } = plan;
  const pathKey = (value) => caseInsensitive ? value.toLowerCase() : value;
  const states = /* @__PURE__ */ new Map();
  const stateFor = async (absolute) => {
    const existing = states.get(absolute);
    if (existing) return existing;
    const read = await readText(absolute);
    const text = read && !read.binary ? read : null;
    const info = read ? await stat(absolute) : void 0;
    const state = {
      absolute,
      display: displayPath(root, absolute),
      original: text?.text ?? "",
      content: text?.text ?? null,
      bom: text?.bom ?? false,
      binary: read?.binary === true,
      ...info ? { mode: info.mode & 4095 } : {},
      status: read ? "modified" : "added"
    };
    states.set(absolute, state);
    return state;
  };
  for (const { hunk, absolute, moveAbsolute } of plan.hunks) {
    const state = await stateFor(absolute);
    if (hunk.type === "add") {
      if (state.content !== null || state.binary) {
        throw new Error(`Failed to add ${state.display}: file already exists`);
      }
      const added = splitBom(hunk.contents);
      state.original = "";
      state.content = added.text;
      state.bom = added.bom;
      state.status = "added";
      continue;
    }
    if (state.binary) {
      throw new Error(`Failed to ${hunk.type} ${state.display}: binary file is not supported`);
    }
    if (hunk.type === "delete") {
      if (state.content === null) {
        throw new Error(`Failed to delete ${state.display}: file does not exist`);
      }
      state.content = null;
      state.status = "deleted";
      continue;
    }
    if (state.content === null) {
      throw new Error(`Failed to update ${state.display}: file does not exist`);
    }
    const derived = deriveUpdate(state.display, hunk.chunks, joinBom(state.content, state.bom));
    if (!hunk.movePath) {
      state.content = derived.content;
      state.bom = derived.bom;
      if (state.status !== "added") state.status = "modified";
      continue;
    }
    if (moveAbsolute === void 0) {
      throw new Error(`Failed to move ${state.display}: destination was not resolved`);
    }
    if (pathKey(moveAbsolute) === pathKey(state.absolute)) {
      state.content = derived.content;
      state.bom = derived.bom;
      if (state.status !== "added") state.status = "modified";
      state.moveTo = moveAbsolute;
      state.display = displayPath(root, moveAbsolute);
      continue;
    }
    const target = await stateFor(moveAbsolute);
    if (target.content !== null || target.binary) {
      throw new Error(`Failed to move ${state.display}: target ${target.display} exists`);
    }
    state.content = null;
    state.movedAway = true;
    target.original = state.original;
    target.content = derived.content;
    target.bom = derived.bom;
    if (state.mode !== void 0) target.mode = state.mode;
    target.status = "modified";
    target.movedFrom = state.absolute;
  }
  const changed = [...states.values()].filter(
    (state) => !state.movedAway && (state.original !== (state.content ?? "") || state.moveTo || state.movedFrom)
  );
  if (changed.length === 0) return { files: [] };
  const resources = [
    .../* @__PURE__ */ new Set([
      ...changed.flatMap((state) => [
        state.display,
        ...state.moveTo ? [displayPath(root, state.moveTo)] : []
      ]),
      ...[...states.values()].filter((state) => state.movedAway).map((state) => state.display)
    ])
  ].sort();
  await input.assertPermission(resources);
  const snapshots = /* @__PURE__ */ new Map();
  const remember = async (absolute, display) => {
    if (snapshots.has(absolute)) return;
    snapshots.set(absolute, await snapshotPath(absolute, display));
  };
  for (const state of changed) {
    await remember(state.absolute, state.display);
    if (state.moveTo) await remember(state.moveTo, displayPath(root, state.moveTo));
  }
  for (const state of states.values()) {
    if (state.movedAway) await remember(state.absolute, state.display);
  }
  const completed = [];
  try {
    for (const state of changed) {
      await input.beforeWrite?.(state.display);
      if (state.content === null) {
        await unlink(state.absolute);
        completed.push(state.display);
        continue;
      }
      const bytes = joinBom(state.content, state.bom);
      if (state.moveTo) {
        await mkdir(path2.dirname(state.absolute), { recursive: true });
        await writeFile(state.absolute, bytes);
        if (state.mode !== void 0) {
          await chmod(state.absolute, state.mode).catch(() => {
          });
        }
        await rename(state.absolute, state.moveTo);
        completed.push(displayPath(root, state.moveTo));
      } else {
        await mkdir(path2.dirname(state.absolute), { recursive: true });
        await writeFile(state.absolute, bytes);
        if (state.mode !== void 0) {
          await chmod(state.absolute, state.mode).catch(() => {
          });
        }
        completed.push(state.display);
      }
    }
    for (const state of states.values()) {
      if (!state.movedAway) continue;
      await input.beforeWrite?.(state.display);
      await unlink(state.absolute);
      completed.push(state.display);
    }
  } catch (error) {
    const rollbackErrors = await rollback([...snapshots.values()]);
    const message = error instanceof Error ? error.message : String(error);
    const suffix = completed.length ? `. Completed before failure: ${completed.join(", ")}` : "";
    const recovery = rollbackErrors.length ? `. Rollback failed: ${rollbackErrors.join("; ")}` : ". Rolled back completed changes.";
    throw new Error(`${message}${suffix}${recovery}`, { cause: error });
  }
  return {
    files: changed.filter((state) => !state.movedAway).map(
      (state) => makeFileResult(
        state.display,
        state.status === "added" ? "" : state.original,
        state.status === "deleted" ? "" : state.content ?? "",
        state.status
      )
    )
  };
}

// src/tools/apply-patch/render.ts
var letter = (status) => status === "added" ? "A" : status === "deleted" ? "D" : "M";
function renderResult(files, style, maxDiffLines, maxDiffChars) {
  const entries = files.map((file) => {
    const label = `${letter(file.status)} ${file.file}${style === "summary" ? "" : ` (+${file.additions} -${file.deletions})`}`;
    if (style !== "diff") return label;
    const body = clipDiff(file.patch, maxDiffLines, maxDiffChars);
    return body ? `${label}
${body}` : label;
  });
  return ["Success. Updated the following files:", ...entries].join("\n");
}
function clipDiff(patch, maxLines, maxChars) {
  const lines = patch.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith("@@"));
  const body = start === -1 ? lines : lines.slice(start);
  if (start === -1) return "";
  const limited = body.slice(0, maxLines);
  const text = limited.join("\n").trimEnd();
  let clipped = text;
  let truncated = limited.length < body.length;
  if (text.length > maxChars) {
    truncated = true;
    const cut = text.slice(0, maxChars);
    const lastNewline = cut.lastIndexOf("\n");
    clipped = (lastNewline === -1 ? "" : cut.slice(0, lastNewline)).trimEnd();
  }
  if (!truncated) return clipped;
  return clipped ? `${clipped}
... diff truncated ...` : "... diff truncated ...";
}

// src/tools/apply-patch/index.ts
var TOOL_NAME = "pk_apply_patch";
var PATCH_DESCRIPTION = `Use ${TOOL_NAME} to edit files. The input is a stripped-down, file-oriented diff:

*** Begin Patch
*** Add File: path/to/new.ts
+line one
*** Update File: path/to/existing.ts
@@ context line
-old
+new
*** Delete File: path/to/obsolete.ts
*** End Patch

Each operation starts with a header. Add File content lines must start with '+'.
Update hunks use ' ' for context, '-' for removed lines, and '+' for added lines.
*** Move to: path/to/new-name.ts may follow an Update File header.`;
var INPUT_SCHEMA = {
  type: "object",
  properties: {
    patchText: {
      type: "string",
      description: "The full patch text describing add, update, and delete operations"
    }
  },
  required: ["patchText"],
  additionalProperties: false
};
function readPatchText(input) {
  if (typeof input === "string") return input;
  if (typeof input === "object" && input !== null && "patchText" in input) {
    const value = input.patchText;
    if (typeof value === "string") return value;
  }
  throw new Error("patchText is required");
}
function createTool(options, plugin) {
  const resolve = typeof options === "function" ? options : () => options;
  return {
    name: TOOL_NAME,
    description: PATCH_DESCRIPTION,
    input: INPUT_SCHEMA,
    freeform: { type: "text" },
    // Keep the tool on the provider's native tool list. Code Mode is intentionally
    // not used: the model should call pk_apply_patch directly.
    options: { codemode: false, permission: "edit" },
    async execute(input, toolContext) {
      const patchText = readPatchText(input);
      if (!patchText.trim()) throw new Error("patchText is required");
      const effective = resolve(toolContext.sessionID);
      if (!effective) throw new Error(`${TOOL_NAME} is not enabled for this model`);
      const session = await plugin.session.get({ sessionID: toolContext.sessionID });
      const result = await applyPatch({
        patchText,
        root: session.location.directory,
        allowOutsideRoot: effective.allowOutsideRoot,
        assertPermission: async (resources) => {
          await plugin.permission.assert({
            sessionID: toolContext.sessionID,
            agent: toolContext.agent,
            source: {
              type: "tool",
              messageID: toolContext.messageID,
              id: toolContext.id
            },
            action: "edit",
            resources: [...resources],
            save: [...resources]
          });
        }
      });
      return {
        content: renderResult(
          result.files,
          effective.resultStyle,
          effective.maxDiffLines,
          effective.maxDiffChars
        ),
        metadata: { files: result.files }
      };
    }
  };
}

// src/index.ts
var PLUGIN_ID = "opencode-pocketknife";
var index_default = Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const options = parseOptions(ctx.options);
    const sessionOptions = /* @__PURE__ */ new Map();
    const tools = await ctx.tool.transform((editor) => {
      editor.add(createTool((sessionID) => sessionOptions.get(sessionID), ctx));
    });
    const hook = await ctx.session.hook("context", (event) => {
      const effective = resolveModelOptions(event.model, options);
      if (!effective) {
        delete event.tools[TOOL_NAME];
        sessionOptions.delete(event.sessionID);
        return;
      }
      sessionOptions.set(event.sessionID, effective);
      for (const name of effective.hideNative) {
        if (name === TOOL_NAME) continue;
        delete event.tools[name];
      }
    });
    return async () => {
      sessionOptions.clear();
      await Promise.all([tools.dispose(), hook.dispose()]);
    };
  }
});
var lockState = {
  snapshot: (paths) => applyLocks.snapshot(paths),
  locked: (path3) => applyLocks.locked(path3),
  get pending() {
    return applyLocks.pending;
  }
};
export {
  DEFAULT_APPLY_PATCH_OPTIONS,
  PLUGIN_ID,
  index_default as default,
  isModelEnabled,
  lockState,
  parseOptions,
  regexMatches,
  resolveModelOptions
};
//# sourceMappingURL=index.js.map

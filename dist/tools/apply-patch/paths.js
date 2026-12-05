import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
function inside(root, target) {
    const relative = path.relative(root, target);
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}
async function canonicalExistingAncestor(target) {
    let probe = target;
    while (true) {
        try {
            return await realpath(probe);
        }
        catch {
            const parent = path.dirname(probe);
            if (parent === probe)
                return probe;
            probe = parent;
        }
    }
}
export async function resolveTargetPath(root, requested, allowOutsideRoot) {
    if (requested.trim() === "")
        throw new Error("patch path must not be empty");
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
    }
    catch (error) {
        if (error instanceof Error && error.message.startsWith("patch path is a symlink")) {
            throw error;
        }
    }
    return absolute;
}
export function displayPath(root, absolute) {
    const relative = path.relative(root, absolute);
    if (relative === "")
        return path.basename(absolute);
    if (relative.startsWith("..") || path.isAbsolute(relative))
        return absolute;
    return relative.split(path.sep).join("/");
}
export async function isCaseInsensitive(root) {
    const canonical = await realpath(root);
    const parent = path.dirname(canonical);
    const base = path.basename(canonical);
    const swapped = [...base]
        .map((char) => {
        const lower = char.toLowerCase();
        return char === lower ? char.toUpperCase() : lower;
    })
        .join("");
    if (swapped === base)
        return process.platform === "win32" || process.platform === "darwin";
    try {
        return (await realpath(path.join(parent, swapped))) === canonical;
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=paths.js.map
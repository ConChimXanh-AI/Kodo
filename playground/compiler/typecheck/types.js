export const T_INT = { kind: "Int" };
export const T_FLOAT = { kind: "Float" };
export const T_STR = { kind: "Str" };
export const T_BOOL = { kind: "Bool" };
export const T_UNIT = { kind: "Unit" };
export const T_JSON = { kind: "JsonVal" };
export const T_NEVER = { kind: "Never" };
export const T_UNKNOWN = { kind: "Unknown" };
export const T_RANGE = { kind: "Range" };
export function tList(elem) {
    return { kind: "List", elem };
}
export function tMap(key, val) {
    return { kind: "Map", key, val };
}
export function tOption(inner) {
    return { kind: "Option", inner };
}
export function tResult(ok, err) {
    return { kind: "Result", ok, err };
}
export function tEntry(key, val) {
    return { kind: "Entry", key, val };
}
export function tStruct(name) {
    return { kind: "Struct", name };
}
export function tEnum(name) {
    return { kind: "Enum", name };
}
export function tFn(params, returnType, isIo) {
    return { kind: "Fn", params, returnType, isIo };
}
export function typeToString(t) {
    switch (t.kind) {
        case "Int":
        case "Float":
        case "Str":
        case "Bool":
        case "Unit":
        case "JsonVal":
        case "Never":
        case "Unknown":
        case "Range":
            return t.kind;
        case "List":
            return `List[${typeToString(t.elem)}]`;
        case "Map":
            return `Map[${typeToString(t.key)}, ${typeToString(t.val)}]`;
        case "Option":
            return `Option[${typeToString(t.inner)}]`;
        case "Result":
            return `Result[${typeToString(t.ok)}, ${typeToString(t.err)}]`;
        case "Entry":
            return `Entry[${typeToString(t.key)}, ${typeToString(t.val)}]`;
        case "Struct":
        case "Enum":
            return t.name;
        case "Fn": {
            const ps = t.params.map(typeToString).join(", ");
            const io = t.isIo ? " !io" : "";
            return `fn(${ps}) -> ${typeToString(t.returnType)}${io}`;
        }
    }
}
export function typesEqual(a, b) {
    if (a.kind === "Unknown" || b.kind === "Unknown") {
        return true;
    }
    if (a.kind === "Never" || b.kind === "Never") {
        return true;
    }
    if (a.kind !== b.kind) {
        return false;
    }
    switch (a.kind) {
        case "List":
            return b.kind === "List" && typesEqual(a.elem, b.elem);
        case "Map":
            return b.kind === "Map" && typesEqual(a.key, b.key) && typesEqual(a.val, b.val);
        case "Option":
            return b.kind === "Option" && typesEqual(a.inner, b.inner);
        case "Result":
            return b.kind === "Result" && typesEqual(a.ok, b.ok) && typesEqual(a.err, b.err);
        case "Entry":
            return b.kind === "Entry" && typesEqual(a.key, b.key) && typesEqual(a.val, b.val);
        case "Struct":
            return b.kind === "Struct" && a.name === b.name;
        case "Enum":
            return b.kind === "Enum" && a.name === b.name;
        case "Fn":
            return (b.kind === "Fn" &&
                a.isIo === b.isIo &&
                a.params.length === b.params.length &&
                a.params.every((p, i) => {
                    const bp = b.params[i];
                    return bp !== undefined && typesEqual(p, bp);
                }) &&
                typesEqual(a.returnType, b.returnType));
        default:
            return true;
    }
}
/** Merge two types when unifying branches (`if`/`match`), filling Unknowns from the concrete branch. */
export function unifyTypes(a, b) {
    if (a.kind === "Never")
        return b;
    if (b.kind === "Never")
        return a;
    if (a.kind === "Unknown")
        return b;
    if (b.kind === "Unknown")
        return a;
    if (a.kind !== b.kind)
        return null;
    switch (a.kind) {
        case "List": {
            if (b.kind !== "List")
                return null;
            const elem = unifyTypes(a.elem, b.elem);
            return elem !== null ? tList(elem) : null;
        }
        case "Map": {
            if (b.kind !== "Map")
                return null;
            const k = unifyTypes(a.key, b.key);
            const v = unifyTypes(a.val, b.val);
            return k !== null && v !== null ? tMap(k, v) : null;
        }
        case "Option": {
            if (b.kind !== "Option")
                return null;
            const inner = unifyTypes(a.inner, b.inner);
            return inner !== null ? tOption(inner) : null;
        }
        case "Result": {
            if (b.kind !== "Result")
                return null;
            const ok = unifyTypes(a.ok, b.ok);
            const err = unifyTypes(a.err, b.err);
            return ok !== null && err !== null ? tResult(ok, err) : null;
        }
        case "Entry": {
            if (b.kind !== "Entry")
                return null;
            const k = unifyTypes(a.key, b.key);
            const v = unifyTypes(a.val, b.val);
            return k !== null && v !== null ? tEntry(k, v) : null;
        }
        case "Struct":
            return b.kind === "Struct" && a.name === b.name ? a : null;
        case "Enum":
            return b.kind === "Enum" && a.name === b.name ? a : null;
        case "Fn": {
            if (b.kind !== "Fn" || a.params.length !== b.params.length || a.isIo !== b.isIo) {
                return null;
            }
            const params = [];
            for (let i = 0; i < a.params.length; i += 1) {
                const ap = a.params[i];
                const bp = b.params[i];
                if (ap === undefined || bp === undefined)
                    return null;
                const u = unifyTypes(ap, bp);
                if (u === null)
                    return null;
                params.push(u);
            }
            const ret = unifyTypes(a.returnType, b.returnType);
            return ret !== null ? tFn(params, ret, a.isIo) : null;
        }
        default:
            return a;
    }
}
export function isConcrete(t) {
    switch (t.kind) {
        case "Unknown":
            return false;
        case "List":
            return isConcrete(t.elem);
        case "Map":
            return isConcrete(t.key) && isConcrete(t.val);
        case "Option":
            return isConcrete(t.inner);
        case "Result":
            return isConcrete(t.ok) && isConcrete(t.err);
        case "Entry":
            return isConcrete(t.key) && isConcrete(t.val);
        case "Fn":
            return t.params.every(isConcrete) && isConcrete(t.returnType);
        default:
            return true;
    }
}
export function isMapKeyType(t) {
    return t.kind === "Str" || t.kind === "Int" || t.kind === "Bool" || t.kind === "Unknown";
}
export function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    if (m === 0)
        return n;
    if (n === 0)
        return m;
    const dp = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i += 1) {
        let prev = dp[0] ?? 0;
        dp[0] = i;
        for (let j = 1; j <= n; j += 1) {
            const temp = dp[j] ?? 0;
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            dp[j] = Math.min((dp[j] ?? 0) + 1, (dp[j - 1] ?? 0) + 1, prev + cost);
            prev = temp;
        }
    }
    return dp[n] ?? m;
}
export function findClosestName(target, candidates, maxDistance = 2) {
    let best = null;
    let bestDist = maxDistance + 1;
    for (const cand of candidates) {
        if (cand === target)
            continue;
        const dist = levenshtein(target, cand);
        if (dist < bestDist) {
            bestDist = dist;
            best = cand;
        }
    }
    return best;
}
//# sourceMappingURL=types.js.map
import { createDiagnostic } from "../diagnostics/diagnostic.js";
import { typeToString } from "./types.js";
function isIrrefutable(pat) {
    return pat.kind === "WildcardPattern" || pat.kind === "IdentPattern";
}
export function checkMatchExhaustive(scrutineeType, arms, span, enums) {
    if (scrutineeType.kind === "Unknown" || scrutineeType.kind === "Never") {
        return null;
    }
    // Arms with guards cannot guarantee exhaustiveness
    const unguarded = arms.filter((a) => a.guard === null);
    for (const arm of unguarded) {
        if (isIrrefutable(arm.pattern)) {
            return null;
        }
    }
    if (scrutineeType.kind === "Bool") {
        let hasTrue = false;
        let hasFalse = false;
        for (const arm of unguarded) {
            if (arm.pattern.kind === "LiteralPattern" && arm.pattern.litKind === "Bool") {
                if (arm.pattern.value === true)
                    hasTrue = true;
                if (arm.pattern.value === false)
                    hasFalse = true;
            }
        }
        const missing = [];
        if (!hasTrue)
            missing.push("true");
        if (!hasFalse)
            missing.push("false");
        if (missing.length === 0)
            return null;
        return createDiagnostic({
            code: "E3030",
            span,
            message: `Non-exhaustive match on Bool: missing ${missing.join(", ")}`,
            hint: `Add arms for ${missing.join(", ")} or a wildcard \`_ => ...\`.`,
            expected: "exhaustive Bool patterns",
            found: `missing ${missing.join(", ")}`,
        });
    }
    if (scrutineeType.kind === "Option") {
        let hasSome = false;
        let hasNone = false;
        for (const arm of unguarded) {
            if (arm.pattern.kind === "ConstructorPattern") {
                if (arm.pattern.name === "None") {
                    hasNone = true;
                }
                else if (arm.pattern.name === "Some") {
                    const inner = arm.pattern.args[0]?.pattern;
                    if (inner === undefined || isIrrefutable(inner)) {
                        hasSome = true;
                    }
                }
            }
        }
        const missing = [];
        if (!hasSome)
            missing.push("Some(_)");
        if (!hasNone)
            missing.push("None");
        if (missing.length === 0)
            return null;
        return createDiagnostic({
            code: "E3030",
            span,
            message: `Non-exhaustive match on ${typeToString(scrutineeType)}: missing ${missing.join(", ")}`,
            hint: `Cover all cases: add ${missing.join(" and ")}.`,
            expected: "exhaustive Option patterns",
            found: `missing ${missing.join(", ")}`,
        });
    }
    if (scrutineeType.kind === "Result") {
        let hasOk = false;
        let hasErr = false;
        for (const arm of unguarded) {
            if (arm.pattern.kind === "ConstructorPattern") {
                if (arm.pattern.name === "Ok") {
                    const inner = arm.pattern.args[0]?.pattern;
                    if (inner === undefined || isIrrefutable(inner)) {
                        hasOk = true;
                    }
                }
                else if (arm.pattern.name === "Err") {
                    const inner = arm.pattern.args[0]?.pattern;
                    if (inner === undefined || isIrrefutable(inner)) {
                        hasErr = true;
                    }
                }
            }
        }
        const missing = [];
        if (!hasOk)
            missing.push("Ok(_)");
        if (!hasErr)
            missing.push("Err(_)");
        if (missing.length === 0)
            return null;
        return createDiagnostic({
            code: "E3030",
            span,
            message: `Non-exhaustive match on ${typeToString(scrutineeType)}: missing ${missing.join(", ")}`,
            hint: `Handle both \`Ok(...)\` and \`Err(...)\` branches.`,
            expected: "exhaustive Result patterns",
            found: `missing ${missing.join(", ")}`,
        });
    }
    if (scrutineeType.kind === "Enum") {
        const def = enums.get(scrutineeType.name);
        if (def === undefined)
            return null;
        const covered = new Set();
        for (const arm of unguarded) {
            if (arm.pattern.kind === "ConstructorPattern") {
                const variant = def.variantMap.get(arm.pattern.name);
                if (variant !== undefined) {
                    // A variant arm covers the variant if every subpattern is irrefutable
                    const allIrrefutable = arm.pattern.args.every((a) => isIrrefutable(a.pattern));
                    if (allIrrefutable) {
                        covered.add(variant.name);
                    }
                }
            }
        }
        const missing = def.variants.map((v) => v.name).filter((n) => !covered.has(n));
        if (missing.length === 0)
            return null;
        return createDiagnostic({
            code: "E3030",
            span,
            message: `Non-exhaustive match on enum ${def.name}: missing ${missing.join(", ")}`,
            hint: `Add match arms for ${missing.join(", ")} or a wildcard \`_ => ...\`.`,
            expected: `all variants of ${def.name}`,
            found: `missing ${missing.join(", ")}`,
        });
    }
    if (scrutineeType.kind === "Struct") {
        for (const arm of unguarded) {
            if (arm.pattern.kind === "ConstructorPattern" &&
                arm.pattern.name === scrutineeType.name &&
                arm.pattern.args.every((a) => isIrrefutable(a.pattern))) {
                return null;
            }
        }
        return createDiagnostic({
            code: "E3030",
            span,
            message: `Non-exhaustive match on struct ${scrutineeType.name}`,
            hint: `Add a catch-all arm \`_ => ...\` or unconditional \`${scrutineeType.name}(...)\` pattern.`,
            expected: "exhaustive pattern or '_'",
            found: "missing catch-all arm",
        });
    }
    return createDiagnostic({
        code: "E3030",
        span,
        message: `Non-exhaustive match on ${typeToString(scrutineeType)}: wildcard '_' arm required`,
        hint: `Add a catch-all arm \`_ => ...\` at the end of match.`,
        expected: "wildcard '_' arm",
        found: "missing '_'",
    });
}
//# sourceMappingURL=exhaustiveness.js.map
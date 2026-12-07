import { findFixedStdlibMethod, getNamespaceMethodNames, STDLIB_NAMESPACES, } from "./stdlib_types.js";
import { findClosestName, isMapKeyType, T_BOOL, T_FLOAT, T_INT, T_STR, T_UNKNOWN, tEntry, tEnum, tFn, tList, tMap, tOption, tResult, tStruct, typesEqual, typeToString, unifyTypes, } from "./types.js";
export function checkCallWithCallee(env, callee, args, span, scope, expected, firstArgChecked, firstArgPrecomputedType) {
    if (callee.kind === "IdentExpr") {
        const name = callee.name;
        if (name === "Some") {
            checkPositionalCount(env, name, args, 1, span, scope, firstArgChecked);
            const expInner = expected?.kind === "Option" ? expected.inner : null;
            const valT = args[0] !== undefined
                ? evalArg(env, args[0], scope, expInner, firstArgChecked ? firstArgPrecomputedType : null)
                : T_UNKNOWN;
            return tOption(valT);
        }
        if (name === "Ok") {
            checkPositionalCount(env, name, args, 1, span, scope, firstArgChecked);
            const expOk = expected?.kind === "Result" ? expected.ok : null;
            const expErr = expected?.kind === "Result" ? expected.err : T_UNKNOWN;
            const valT = args[0] !== undefined
                ? evalArg(env, args[0], scope, expOk, firstArgChecked ? firstArgPrecomputedType : null)
                : T_UNKNOWN;
            return tResult(valT, expErr);
        }
        if (name === "Err") {
            checkPositionalCount(env, name, args, 1, span, scope, firstArgChecked);
            const expOk = expected?.kind === "Result" ? expected.ok : T_UNKNOWN;
            const expErr = expected?.kind === "Result" ? expected.err : null;
            const valT = args[0] !== undefined
                ? evalArg(env, args[0], scope, expErr, firstArgChecked ? firstArgPrecomputedType : null)
                : T_UNKNOWN;
            return tResult(expOk, valT);
        }
        if (name === "Int" || name === "Float" || name === "Str") {
            checkPositionalCount(env, name, args, 1, span, scope, firstArgChecked);
            if (args[0] !== undefined) {
                const argT = evalArg(env, args[0], scope, null, firstArgChecked ? firstArgPrecomputedType : null);
                if (name === "Int" && argT.kind !== "Float" && argT.kind !== "Int" && argT.kind !== "Unknown") {
                    env.addError("E3010", args[0].span, `\`Int(...)\` expects Float (use \`Int.parse(s)\` for Str)`, `Got ${typeToString(argT)}.`);
                }
                else if (name === "Float" && argT.kind !== "Int" && argT.kind !== "Float" && argT.kind !== "Unknown") {
                    env.addError("E3010", args[0].span, `\`Float(...)\` expects Int (use \`Float.parse(s)\` for Str)`, `Got ${typeToString(argT)}.`);
                }
            }
            return name === "Int" ? T_INT : name === "Float" ? T_FLOAT : T_STR;
        }
        const sDef = env.structs.get(name);
        if (sDef !== undefined) {
            checkConstructArgs(env, name, sDef.fields, sDef.fieldMap, args, span, scope, firstArgChecked, firstArgPrecomputedType);
            return tStruct(name);
        }
        const enumName = env.variantToEnum.get(name);
        if (enumName !== undefined) {
            const vDef = env.enums.get(enumName)?.variantMap.get(name);
            if (vDef !== undefined) {
                checkConstructArgs(env, name, vDef.fields, vDef.fieldMap, args, span, scope, firstArgChecked, firstArgPrecomputedType);
            }
            return tEnum(enumName);
        }
        const binding = scope.lookup(name);
        if (binding === null) {
            const closest = findClosestName(name, [...scope.allNames(), ...env.allTopLevelCandidates()]);
            env.addError("E3001", callee.span, `Undefined function '${name}'`, closest !== null ? `Did you mean \`${closest}\`?` : "Declare this function before calling it.", "defined function", name);
            for (let i = firstArgChecked ? 1 : 0; i < args.length; i += 1) {
                const a = args[i];
                if (a !== undefined)
                    env.checkExpr(a.value, scope, null);
            }
            return T_UNKNOWN;
        }
        if (binding.type.kind !== "Fn") {
            if (binding.type.kind !== "Unknown") {
                env.addError("E3010", callee.span, `'${name}' of type ${typeToString(binding.type)} is not callable`, "Only functions and constructors can be called.");
            }
            return T_UNKNOWN;
        }
        env.setType(callee, binding.type);
        checkIoAccess(env, name, binding.type.isIo, span);
        checkFnCallArgs(env, name, binding.type.params, args, span, scope, firstArgChecked, firstArgPrecomputedType);
        return binding.type.returnType;
    }
    if (callee.kind === "MemberExpr") {
        const obj = callee.object;
        const method = callee.member;
        if (obj.kind === "IdentExpr" && STDLIB_NAMESPACES.has(obj.name) && scope.lookup(obj.name) === null) {
            return checkStdlibNamespaceCall(env, obj.name, method, args, span, scope, expected, firstArgChecked, firstArgPrecomputedType);
        }
        const recvType = env.checkExpr(obj, scope, null);
        if (recvType.kind === "Unknown") {
            for (let i = firstArgChecked ? 1 : 0; i < args.length; i += 1) {
                const a = args[i];
                if (a !== undefined)
                    env.checkExpr(a.value, scope, null);
            }
            return T_UNKNOWN;
        }
        const ns = recvType.kind === "List"
            ? "List"
            : recvType.kind === "Map"
                ? "Map"
                : recvType.kind === "Str"
                    ? "Str"
                    : recvType.kind === "Result"
                        ? "Result"
                        : recvType.kind === "Option"
                            ? "Option"
                            : null;
        if (ns === null) {
            env.addError("E3001", callee.span, `Type ${typeToString(recvType)} has no method '${method}'`, "Use fields via `.field` or static stdlib helpers.");
            return T_UNKNOWN;
        }
        const prepended = { name: null, value: obj, span: obj.span };
        return checkStdlibNamespaceCall(env, ns, method, [prepended, ...args], span, scope, expected, true, recvType);
    }
    const calleeType = env.checkExpr(callee, scope, null);
    if (calleeType.kind !== "Fn") {
        if (calleeType.kind !== "Unknown") {
            env.addError("E3010", callee.span, `Value of type ${typeToString(calleeType)} is not callable`, "Call a function value.");
        }
        return T_UNKNOWN;
    }
    checkIoAccess(env, "<lambda>", calleeType.isIo, span);
    checkFnCallArgs(env, "<lambda>", calleeType.params, args, span, scope, firstArgChecked, firstArgPrecomputedType);
    return calleeType.returnType;
}
function checkStdlibNamespaceCall(env, ns, method, args, span, scope, expected, firstArgChecked, firstArgPrecomputedType) {
    const fixed = findFixedStdlibMethod(ns, method);
    if (fixed !== null) {
        checkIoAccess(env, `${ns}.${method}`, fixed.isIo, span);
        checkFnCallArgs(env, `${ns}.${method}`, fixed.params, args, span, scope, firstArgChecked, firstArgPrecomputedType);
        return fixed.returnType;
    }
    if (ns === "List") {
        return checkListMethod(env, method, args, span, scope, expected, firstArgChecked, firstArgPrecomputedType);
    }
    if (ns === "Map") {
        return checkMapMethod(env, method, args, span, scope, firstArgChecked, firstArgPrecomputedType);
    }
    if (ns === "Result") {
        return checkResultMethod(env, method, args, span, scope, expected, firstArgChecked, firstArgPrecomputedType);
    }
    if (ns === "Option") {
        return checkOptionMethod(env, method, args, span, scope, expected, firstArgChecked, firstArgPrecomputedType);
    }
    const valid = getNamespaceMethodNames(ns);
    const closest = findClosestName(method, valid);
    env.addError("E3001", span, `Namespace '${ns}' has no function '${method}'`, closest !== null ? `Did you mean \`${ns}.${closest}\`?` : `Available: ${valid.join(", ")}.`);
    return T_UNKNOWN;
}
function checkListMethod(env, method, args, span, scope, expected, firstArgChecked, firstArgPrecomputedType) {
    const listArg = args[0];
    const listType = listArg !== undefined
        ? evalArg(env, listArg, scope, null, firstArgChecked ? firstArgPrecomputedType : null)
        : T_UNKNOWN;
    const elemType = listType.kind === "List" ? listType.elem : T_UNKNOWN;
    if (listArg !== undefined && listType.kind !== "List" && listType.kind !== "Unknown") {
        env.addError("E3010", listArg.span, `List.${method} expects List[T] as first argument`, `Found ${typeToString(listType)}.`, "List[T]", typeToString(listType));
    }
    switch (method) {
        case "len":
            checkArgCount(env, "List.len", args, 1, span);
            return T_INT;
        case "is_empty":
            checkArgCount(env, "List.is_empty", args, 1, span);
            return T_BOOL;
        case "first":
        case "last":
            checkArgCount(env, `List.${method}`, args, 1, span);
            return tOption(elemType);
        case "reverse":
        case "unique":
            checkArgCount(env, `List.${method}`, args, 1, span);
            return tList(elemType);
        case "sum":
            checkArgCount(env, "List.sum", args, 1, span);
            if (elemType.kind !== "Int" && elemType.kind !== "Unknown") {
                env.addError("E3010", span, `List.sum requires List[Int]`, `Found ${typeToString(listType)}.`);
            }
            return T_INT;
        case "sum_float":
            checkArgCount(env, "List.sum_float", args, 1, span);
            if (elemType.kind !== "Float" && elemType.kind !== "Unknown") {
                env.addError("E3010", span, `List.sum_float requires List[Float]`, `Found ${typeToString(listType)}.`);
            }
            return T_FLOAT;
        case "get": {
            checkArgCount(env, "List.get", args, 2, span);
            if (args[1] !== undefined) {
                const idxT = evalArg(env, args[1], scope, T_INT, null);
                if (!typesEqual(idxT, T_INT)) {
                    env.addError("E3010", args[1].span, "List.get index must be Int", `Found ${typeToString(idxT)}.`);
                }
            }
            return tOption(elemType);
        }
        case "take":
        case "drop": {
            checkArgCount(env, `List.${method}`, args, 2, span);
            if (args[1] !== undefined) {
                const nT = evalArg(env, args[1], scope, T_INT, null);
                if (!typesEqual(nT, T_INT)) {
                    env.addError("E3010", args[1].span, `List.${method} count must be Int`, `Found ${typeToString(nT)}.`);
                }
            }
            return tList(elemType);
        }
        case "push": {
            checkArgCount(env, "List.push", args, 2, span);
            let finalElem = elemType;
            if (args[1] !== undefined) {
                const itemT = evalArg(env, args[1], scope, elemType.kind !== "Unknown" ? elemType : null, null);
                const u = unifyTypes(elemType, itemT);
                if (u === null) {
                    env.addError("E3010", args[1].span, "List.push item type mismatch", `Expected ${typeToString(elemType)}, got ${typeToString(itemT)}.`);
                }
                else {
                    finalElem = u;
                }
            }
            return tList(finalElem);
        }
        case "concat": {
            checkArgCount(env, "List.concat", args, 2, span);
            let finalElem = elemType;
            if (args[1] !== undefined) {
                const otherExp = elemType.kind !== "Unknown" ? tList(elemType) : null;
                const otherT = evalArg(env, args[1], scope, otherExp, null);
                if (otherT.kind !== "List" && otherT.kind !== "Unknown") {
                    env.addError("E3010", args[1].span, "List.concat second argument must be List[T]", `Found ${typeToString(otherT)}.`);
                }
                else if (otherT.kind === "List") {
                    const u = unifyTypes(elemType, otherT.elem);
                    if (u === null) {
                        env.addError("E3010", args[1].span, "List.concat element type mismatch", `Expected List[${typeToString(elemType)}], got ${typeToString(otherT)}.`);
                    }
                    else {
                        finalElem = u;
                    }
                }
            }
            return tList(finalElem);
        }
        case "contains": {
            checkArgCount(env, "List.contains", args, 2, span);
            if (args[1] !== undefined) {
                const itemT = evalArg(env, args[1], scope, elemType.kind !== "Unknown" ? elemType : null, null);
                if (unifyTypes(elemType, itemT) === null) {
                    env.addError("E3010", args[1].span, "List.contains item type mismatch", `Expected ${typeToString(elemType)}, got ${typeToString(itemT)}.`);
                }
            }
            return T_BOOL;
        }
        case "filter": {
            checkArgCount(env, "List.filter", args, 2, span);
            if (args[1] !== undefined) {
                const expPred = tFn([elemType], T_BOOL, false);
                const predT = evalArg(env, args[1], scope, expPred, null);
                verifyCallbackType(env, "List.filter", predT, expPred, args[1].span, span);
            }
            return tList(elemType);
        }
        case "find": {
            checkArgCount(env, "List.find", args, 2, span);
            if (args[1] !== undefined) {
                const expPred = tFn([elemType], T_BOOL, false);
                const predT = evalArg(env, args[1], scope, expPred, null);
                verifyCallbackType(env, "List.find", predT, expPred, args[1].span, span);
            }
            return tOption(elemType);
        }
        case "any":
        case "all": {
            checkArgCount(env, `List.${method}`, args, 2, span);
            if (args[1] !== undefined) {
                const expPred = tFn([elemType], T_BOOL, false);
                const predT = evalArg(env, args[1], scope, expPred, null);
                verifyCallbackType(env, `List.${method}`, predT, expPred, args[1].span, span);
            }
            return T_BOOL;
        }
        case "map": {
            checkArgCount(env, "List.map", args, 2, span);
            let outElem = T_UNKNOWN;
            if (args[1] !== undefined) {
                const expOut = expected?.kind === "List" ? expected.elem : T_UNKNOWN;
                const expFn = tFn([elemType], expOut, false);
                const fnT = evalArg(env, args[1], scope, expFn, null);
                verifyCallbackType(env, "List.map", fnT, tFn([elemType], T_UNKNOWN, false), args[1].span, span);
                if (fnT.kind === "Fn")
                    outElem = fnT.returnType;
            }
            return tList(outElem);
        }
        case "flat_map": {
            checkArgCount(env, "List.flat_map", args, 2, span);
            let outElem = T_UNKNOWN;
            if (args[1] !== undefined) {
                const expOut = expected?.kind === "List" ? expected.elem : T_UNKNOWN;
                const expFn = tFn([elemType], tList(expOut), false);
                const fnT = evalArg(env, args[1], scope, expFn, null);
                verifyCallbackType(env, "List.flat_map", fnT, tFn([elemType], tList(T_UNKNOWN), false), args[1].span, span);
                if (fnT.kind === "Fn") {
                    if (fnT.returnType.kind === "List") {
                        outElem = fnT.returnType.elem;
                    }
                    else if (fnT.returnType.kind !== "Unknown") {
                        env.addError("E3010", args[1].span, "List.flat_map callback must return List[U]", `Found ${typeToString(fnT.returnType)}.`);
                    }
                }
            }
            return tList(outElem);
        }
        case "fold": {
            checkArgCount(env, "List.fold", args, 3, span);
            let accType = expected ?? T_UNKNOWN;
            if (args[1] !== undefined) {
                accType = evalArg(env, args[1], scope, expected, null);
            }
            if (args[2] !== undefined) {
                const expFn = tFn([accType, elemType], accType, false);
                const fnT = evalArg(env, args[2], scope, expFn, null);
                verifyCallbackType(env, "List.fold", fnT, expFn, args[2].span, span);
                if (fnT.kind === "Fn" && fnT.returnType.kind !== "Unknown") {
                    accType = fnT.returnType;
                }
            }
            return accType;
        }
        case "sort_by": {
            checkArgCount(env, "List.sort_by", args, 2, span);
            if (args[1] !== undefined) {
                const expFn = tFn([elemType], T_UNKNOWN, false);
                const fnT = evalArg(env, args[1], scope, expFn, null);
                verifyCallbackType(env, "List.sort_by", fnT, expFn, args[1].span, span);
                if (fnT.kind === "Fn" &&
                    fnT.returnType.kind !== "Int" &&
                    fnT.returnType.kind !== "Float" &&
                    fnT.returnType.kind !== "Str" &&
                    fnT.returnType.kind !== "Unknown") {
                    env.addError("E3010", args[1].span, `List.sort_by key must be Int, Float, or Str`, `Found ${typeToString(fnT.returnType)}.`);
                }
            }
            return tList(elemType);
        }
        default: {
            const closest = findClosestName(method, getNamespaceMethodNames("List"));
            env.addError("E3001", span, `Unknown List method '${method}'`, closest !== null ? `Did you mean \`List.${closest}\`?` : "Check `SPEC.md` for supported List functions.");
            return T_UNKNOWN;
        }
    }
}
function checkMapMethod(env, method, args, span, scope, firstArgChecked, firstArgPrecomputedType) {
    const mapArg = args[0];
    const mapType = mapArg !== undefined
        ? evalArg(env, mapArg, scope, null, firstArgChecked ? firstArgPrecomputedType : null)
        : T_UNKNOWN;
    const keyT = mapType.kind === "Map" ? mapType.key : T_UNKNOWN;
    const valT = mapType.kind === "Map" ? mapType.val : T_UNKNOWN;
    if (mapArg !== undefined && mapType.kind !== "Map" && mapType.kind !== "Unknown") {
        env.addError("E3010", mapArg.span, `Map.${method} expects Map[K, V] as first argument`, `Found ${typeToString(mapType)}.`);
    }
    switch (method) {
        case "len":
            checkArgCount(env, "Map.len", args, 1, span);
            return T_INT;
        case "is_empty":
            checkArgCount(env, "Map.is_empty", args, 1, span);
            return T_BOOL;
        case "keys":
            checkArgCount(env, "Map.keys", args, 1, span);
            return tList(keyT);
        case "values":
            checkArgCount(env, "Map.values", args, 1, span);
            return tList(valT);
        case "get": {
            checkArgCount(env, "Map.get", args, 2, span);
            if (args[1] !== undefined) {
                const k = evalArg(env, args[1], scope, keyT.kind !== "Unknown" ? keyT : null, null);
                if (!typesEqual(k, keyT)) {
                    env.addError("E3010", args[1].span, "Map.get key type mismatch", `Expected ${typeToString(keyT)}, got ${typeToString(k)}.`);
                }
            }
            return tOption(valT);
        }
        case "has": {
            checkArgCount(env, "Map.has", args, 2, span);
            if (args[1] !== undefined) {
                const k = evalArg(env, args[1], scope, keyT.kind !== "Unknown" ? keyT : null, null);
                if (!typesEqual(k, keyT)) {
                    env.addError("E3010", args[1].span, "Map.has key type mismatch", `Expected ${typeToString(keyT)}, got ${typeToString(k)}.`);
                }
            }
            return T_BOOL;
        }
        case "remove": {
            checkArgCount(env, "Map.remove", args, 2, span);
            if (args[1] !== undefined) {
                const k = evalArg(env, args[1], scope, keyT.kind !== "Unknown" ? keyT : null, null);
                if (!typesEqual(k, keyT)) {
                    env.addError("E3010", args[1].span, "Map.remove key type mismatch", `Expected ${typeToString(keyT)}, got ${typeToString(k)}.`);
                }
            }
            return tMap(keyT, valT);
        }
        case "set": {
            checkArgCount(env, "Map.set", args, 3, span);
            let finalK = keyT;
            let finalV = valT;
            if (args[1] !== undefined) {
                const k = evalArg(env, args[1], scope, keyT.kind !== "Unknown" ? keyT : null, null);
                if (!isMapKeyType(k)) {
                    env.addError("E3010", args[1].span, `Invalid Map key type '${typeToString(k)}'`, "Map keys must be `Str`, `Int`, or `Bool`.");
                }
                const uk = unifyTypes(keyT, k);
                if (uk === null) {
                    env.addError("E3010", args[1].span, "Map.set key type mismatch", `Expected ${typeToString(keyT)}, got ${typeToString(k)}.`);
                }
                else {
                    finalK = uk;
                }
            }
            if (args[2] !== undefined) {
                const v = evalArg(env, args[2], scope, valT.kind !== "Unknown" ? valT : null, null);
                const uv = unifyTypes(valT, v);
                if (uv === null) {
                    env.addError("E3010", args[2].span, "Map.set value type mismatch", `Expected ${typeToString(valT)}, got ${typeToString(v)}.`);
                }
                else {
                    finalV = uv;
                }
            }
            return tMap(finalK, finalV);
        }
        case "merge": {
            checkArgCount(env, "Map.merge", args, 2, span);
            let finalK = keyT;
            let finalV = valT;
            if (args[1] !== undefined) {
                const otherExp = keyT.kind !== "Unknown" || valT.kind !== "Unknown" ? tMap(keyT, valT) : null;
                const otherT = evalArg(env, args[1], scope, otherExp, null);
                if (otherT.kind !== "Map" && otherT.kind !== "Unknown") {
                    env.addError("E3010", args[1].span, "Map.merge second argument must be Map[K, V]", `Found ${typeToString(otherT)}.`);
                }
                else if (otherT.kind === "Map") {
                    const uk = unifyTypes(keyT, otherT.key);
                    const uv = unifyTypes(valT, otherT.val);
                    if (uk === null || uv === null) {
                        env.addError("E3010", args[1].span, "Map.merge type mismatch", `Expected Map[${typeToString(keyT)}, ${typeToString(valT)}], got ${typeToString(otherT)}.`);
                    }
                    else {
                        finalK = uk;
                        finalV = uv;
                    }
                }
            }
            return tMap(finalK, finalV);
        }
        case "entries":
            checkArgCount(env, "Map.entries", args, 1, span);
            return tList(tEntry(keyT, valT));
        default: {
            const closest = findClosestName(method, getNamespaceMethodNames("Map"));
            env.addError("E3001", span, `Unknown Map method '${method}'`, closest !== null ? `Did you mean \`Map.${closest}\`?` : "Check `SPEC.md` for supported Map functions.");
            return T_UNKNOWN;
        }
    }
}
function checkResultMethod(env, method, args, span, scope, expected, firstArgChecked, firstArgPrecomputedType) {
    const resArg = args[0];
    const resType = resArg !== undefined
        ? evalArg(env, resArg, scope, null, firstArgChecked ? firstArgPrecomputedType : null)
        : T_UNKNOWN;
    const okT = resType.kind === "Result" ? resType.ok : T_UNKNOWN;
    const errT = resType.kind === "Result" ? resType.err : T_UNKNOWN;
    if (resArg !== undefined && resType.kind !== "Result" && resType.kind !== "Unknown") {
        env.addError("E3010", resArg.span, `Result.${method} expects Result[T, E] as first argument`, `Found ${typeToString(resType)}.`);
    }
    switch (method) {
        case "is_ok":
        case "is_err":
            checkArgCount(env, `Result.${method}`, args, 1, span);
            return T_BOOL;
        case "to_option":
            checkArgCount(env, "Result.to_option", args, 1, span);
            return tOption(okT);
        case "unwrap_or": {
            checkArgCount(env, "Result.unwrap_or", args, 2, span);
            let finalOk = okT;
            if (args[1] !== undefined) {
                const fbT = evalArg(env, args[1], scope, okT.kind !== "Unknown" ? okT : expected, null);
                const u = unifyTypes(okT, fbT);
                if (u === null) {
                    env.addError("E3010", args[1].span, "Result.unwrap_or fallback type mismatch", `Expected ${typeToString(okT)}, got ${typeToString(fbT)}.`);
                }
                else {
                    finalOk = u;
                }
            }
            return finalOk;
        }
        case "unwrap_or_else": {
            checkArgCount(env, "Result.unwrap_or_else", args, 2, span);
            let finalOk = okT;
            if (args[1] !== undefined) {
                const targetOk = okT.kind !== "Unknown" ? okT : (expected ?? T_UNKNOWN);
                const expFn = tFn([errT], targetOk, false);
                const fnT = evalArg(env, args[1], scope, expFn, null);
                verifyCallbackType(env, "Result.unwrap_or_else", fnT, tFn([errT], T_UNKNOWN, false), args[1].span, span);
                if (fnT.kind === "Fn") {
                    const u = unifyTypes(okT, fnT.returnType);
                    if (u === null) {
                        env.addError("E3010", args[1].span, "Result.unwrap_or_else callback return type mismatch", `Expected ${typeToString(okT)}, got ${typeToString(fnT.returnType)}.`);
                    }
                    else {
                        finalOk = u;
                    }
                }
            }
            return finalOk;
        }
        case "map": {
            checkArgCount(env, "Result.map", args, 2, span);
            let outOk = T_UNKNOWN;
            if (args[1] !== undefined) {
                const expOut = expected?.kind === "Result" ? expected.ok : T_UNKNOWN;
                const expFn = tFn([okT], expOut, false);
                const fnT = evalArg(env, args[1], scope, expFn, null);
                verifyCallbackType(env, "Result.map", fnT, tFn([okT], T_UNKNOWN, false), args[1].span, span);
                if (fnT.kind === "Fn")
                    outOk = fnT.returnType;
            }
            const outErr = errT.kind !== "Unknown" ? errT : (expected?.kind === "Result" ? expected.err : T_UNKNOWN);
            return tResult(outOk, outErr);
        }
        case "map_err": {
            checkArgCount(env, "Result.map_err", args, 2, span);
            let outErr = T_UNKNOWN;
            if (args[1] !== undefined) {
                const expErr = expected?.kind === "Result" ? expected.err : T_UNKNOWN;
                const expFn = tFn([errT], expErr, false);
                const fnT = evalArg(env, args[1], scope, expFn, null);
                verifyCallbackType(env, "Result.map_err", fnT, tFn([errT], T_UNKNOWN, false), args[1].span, span);
                if (fnT.kind === "Fn")
                    outErr = fnT.returnType;
            }
            const outOk = okT.kind !== "Unknown" ? okT : (expected?.kind === "Result" ? expected.ok : T_UNKNOWN);
            return tResult(outOk, outErr);
        }
        case "and_then": {
            checkArgCount(env, "Result.and_then", args, 2, span);
            let outOk = T_UNKNOWN;
            let finalErr = errT.kind !== "Unknown" ? errT : (expected?.kind === "Result" ? expected.err : T_UNKNOWN);
            if (args[1] !== undefined) {
                const expOut = expected?.kind === "Result" ? expected.ok : T_UNKNOWN;
                const expFn = tFn([okT], tResult(expOut, finalErr), false);
                const fnT = evalArg(env, args[1], scope, expFn, null);
                verifyCallbackType(env, "Result.and_then", fnT, tFn([okT], tResult(T_UNKNOWN, T_UNKNOWN), false), args[1].span, span);
                if (fnT.kind === "Fn") {
                    if (fnT.returnType.kind === "Result") {
                        outOk = fnT.returnType.ok;
                        const ue = unifyTypes(finalErr, fnT.returnType.err);
                        if (ue === null) {
                            env.addError("E3010", args[1].span, "Result.and_then error type mismatch", `Expected Err(${typeToString(finalErr)}), got Err(${typeToString(fnT.returnType.err)}).`);
                        }
                        else {
                            finalErr = ue;
                        }
                    }
                    else if (fnT.returnType.kind !== "Unknown") {
                        env.addError("E3010", args[1].span, "Result.and_then callback must return Result[U, E]", `Found ${typeToString(fnT.returnType)}.`);
                    }
                }
            }
            return tResult(outOk, finalErr);
        }
        default: {
            const closest = findClosestName(method, getNamespaceMethodNames("Result"));
            env.addError("E3001", span, `Unknown Result method '${method}'`, closest !== null ? `Did you mean \`Result.${closest}\`?` : "Check `SPEC.md` for supported Result functions.");
            return T_UNKNOWN;
        }
    }
}
function checkOptionMethod(env, method, args, span, scope, expected, firstArgChecked, firstArgPrecomputedType) {
    const optArg = args[0];
    const optType = optArg !== undefined
        ? evalArg(env, optArg, scope, null, firstArgChecked ? firstArgPrecomputedType : null)
        : T_UNKNOWN;
    const innerT = optType.kind === "Option" ? optType.inner : T_UNKNOWN;
    if (optArg !== undefined && optType.kind !== "Option" && optType.kind !== "Unknown") {
        env.addError("E3010", optArg.span, `Option.${method} expects Option[T] as first argument`, `Found ${typeToString(optType)}.`);
    }
    switch (method) {
        case "is_some":
        case "is_none":
            checkArgCount(env, `Option.${method}`, args, 1, span);
            return T_BOOL;
        case "unwrap_or": {
            checkArgCount(env, "Option.unwrap_or", args, 2, span);
            let finalInner = innerT;
            if (args[1] !== undefined) {
                const fbT = evalArg(env, args[1], scope, innerT.kind !== "Unknown" ? innerT : expected, null);
                const u = unifyTypes(innerT, fbT);
                if (u === null) {
                    env.addError("E3010", args[1].span, "Option.unwrap_or fallback type mismatch", `Expected ${typeToString(innerT)}, got ${typeToString(fbT)}.`);
                }
                else {
                    finalInner = u;
                }
            }
            return finalInner;
        }
        case "map": {
            checkArgCount(env, "Option.map", args, 2, span);
            let outInner = T_UNKNOWN;
            if (args[1] !== undefined) {
                const expOut = expected?.kind === "Option" ? expected.inner : T_UNKNOWN;
                const expFn = tFn([innerT], expOut, false);
                const fnT = evalArg(env, args[1], scope, expFn, null);
                verifyCallbackType(env, "Option.map", fnT, tFn([innerT], T_UNKNOWN, false), args[1].span, span);
                if (fnT.kind === "Fn")
                    outInner = fnT.returnType;
            }
            return tOption(outInner);
        }
        case "and_then": {
            checkArgCount(env, "Option.and_then", args, 2, span);
            let outInner = T_UNKNOWN;
            if (args[1] !== undefined) {
                const expOut = expected?.kind === "Option" ? expected.inner : T_UNKNOWN;
                const expFn = tFn([innerT], tOption(expOut), false);
                const fnT = evalArg(env, args[1], scope, expFn, null);
                verifyCallbackType(env, "Option.and_then", fnT, tFn([innerT], tOption(T_UNKNOWN), false), args[1].span, span);
                if (fnT.kind === "Fn") {
                    if (fnT.returnType.kind === "Option") {
                        outInner = fnT.returnType.inner;
                    }
                    else if (fnT.returnType.kind !== "Unknown") {
                        env.addError("E3010", args[1].span, "Option.and_then callback must return Option[U]", `Found ${typeToString(fnT.returnType)}.`);
                    }
                }
            }
            return tOption(outInner);
        }
        case "ok_or": {
            checkArgCount(env, "Option.ok_or", args, 2, span);
            let errT = T_UNKNOWN;
            if (args[1] !== undefined) {
                const expErr = expected?.kind === "Result" ? expected.err : null;
                errT = evalArg(env, args[1], scope, expErr, null);
            }
            const outOk = innerT.kind !== "Unknown" ? innerT : (expected?.kind === "Result" ? expected.ok : T_UNKNOWN);
            return tResult(outOk, errT);
        }
        default: {
            const closest = findClosestName(method, getNamespaceMethodNames("Option"));
            env.addError("E3001", span, `Unknown Option method '${method}'`, closest !== null ? `Did you mean \`Option.${closest}\`?` : "Check `SPEC.md` for supported Option functions.");
            return T_UNKNOWN;
        }
    }
}
function verifyCallbackType(env, opName, actual, expectedFn, argSpan, callSpan) {
    if (actual.kind === "Unknown")
        return;
    if (actual.kind !== "Fn") {
        env.addError("E3010", argSpan, `${opName} expects a function argument`, `Found ${typeToString(actual)}.`);
        return;
    }
    checkIoAccess(env, `${opName} callback`, actual.isIo, callSpan);
    if (actual.isIo) {
        env.addError("E3040", argSpan, `${opName} callback cannot have \`!io\` effect`, "Keep collection transformation callbacks pure.");
    }
    if (actual.params.length !== expectedFn.params.length || !typesEqual(actual, expectedFn)) {
        env.addError("E3010", argSpan, `${opName} callback type mismatch`, `Expected ${typeToString(expectedFn)}, found ${typeToString(actual)}.`, typeToString(expectedFn), typeToString(actual));
    }
}
function checkIoAccess(env, calleeName, calleeIsIo, span) {
    if (!calleeIsIo)
        return;
    const fnIsIo = env.currentFnIsIo();
    if (fnIsIo === false) {
        env.addError("E3040", span, `Pure function cannot call \`!io\` function '${calleeName}'`, "Add `!io` to the enclosing function signature or move I/O out of pure logic.", "pure function call", `!io call '${calleeName}'`);
    }
}
function checkArgCount(env, name, args, expectedCount, span) {
    if (args.length !== expectedCount) {
        env.addError("E3010", span, `'${name}' expects ${expectedCount} argument(s), got ${args.length}`, `Pass exactly ${expectedCount} argument(s).`, `${expectedCount} arg(s)`, `${args.length}`);
    }
}
function checkPositionalCount(env, name, args, expectedCount, span, scope, firstChecked) {
    checkArgCount(env, name, args, expectedCount, span);
    for (let i = 0; i < args.length; i += 1) {
        const a = args[i];
        if (a !== undefined && a.name !== null) {
            env.addError("E3010", a.span, `'${name}' does not accept named arguments`, "Pass positional argument.");
        }
        if (i >= expectedCount && a !== undefined && !(firstChecked && i === 0)) {
            env.checkExpr(a.value, scope, null);
        }
    }
}
function evalArg(env, arg, scope, expected, precomputed) {
    if (precomputed !== null)
        return precomputed;
    return env.checkExpr(arg.value, scope, expected);
}
function checkFnCallArgs(env, fnName, paramTypes, args, span, scope, firstArgChecked, firstArgPrecomputedType) {
    if (args.length !== paramTypes.length) {
        env.addError("E3010", span, `Function '${fnName}' expects ${paramTypes.length} argument(s), got ${args.length}`, `Pass ${paramTypes.length} argument(s) to '${fnName}'.`, `${paramTypes.length} arg(s)`, `${args.length}`);
    }
    const count = Math.max(args.length, paramTypes.length);
    for (let i = 0; i < count; i += 1) {
        const arg = args[i];
        if (arg === undefined)
            continue;
        if (arg.name !== null) {
            env.addError("E3010", arg.span, `Function '${fnName}' call uses positional arguments, not named '${arg.name}:'`, "Pass arguments positionally without field labels.");
        }
        const pType = paramTypes[i] ?? null;
        const actual = evalArg(env, arg, scope, pType, i === 0 && firstArgChecked ? firstArgPrecomputedType : null);
        if (pType !== null && !typesEqual(pType, actual)) {
            env.addError("E3010", arg.span, `Argument #${i + 1} type mismatch calling '${fnName}'`, `Expected ${typeToString(pType)}, got ${typeToString(actual)}.`, typeToString(pType), typeToString(actual));
        }
    }
}
function checkConstructArgs(env, ctorName, fields, fieldMap, args, span, scope, firstArgChecked, firstArgPrecomputedType) {
    const hasNamed = args.some((a) => a.name !== null);
    const hasPositional = args.some((a) => a.name === null);
    if (hasNamed && hasPositional) {
        env.addError("E3010", span, `Cannot mix named and positional arguments constructing '${ctorName}'`, "Use named arguments `Field: value` consistently.");
    }
    if (!hasNamed) {
        if (args.length !== fields.length) {
            env.addError("E3010", span, `'${ctorName}' expects ${fields.length} field(s), got ${args.length}`, `Pass ${fields.length} field(s): ${fields.map((f) => `${f.name}: ${typeToString(f.type)}`).join(", ")}.`);
        }
        for (let i = 0; i < args.length; i += 1) {
            const arg = args[i];
            const f = fields[i];
            if (arg === undefined)
                continue;
            const vt = evalArg(env, arg, scope, f?.type ?? null, i === 0 && firstArgChecked ? firstArgPrecomputedType : null);
            if (f !== undefined && !typesEqual(f.type, vt)) {
                env.addError("E3010", arg.span, `Field '${f.name}' of '${ctorName}' type mismatch`, `Expected ${typeToString(f.type)}, got ${typeToString(vt)}.`, typeToString(f.type), typeToString(vt));
            }
        }
        return;
    }
    const seen = new Set();
    for (const arg of args) {
        if (arg.name === null)
            continue;
        if (seen.has(arg.name)) {
            env.addError("E3010", arg.span, `Duplicate field '${arg.name}' in '${ctorName}(...)'`, "Remove the duplicate field.");
        }
        seen.add(arg.name);
        const ft = fieldMap.get(arg.name);
        if (ft === undefined) {
            const closest = findClosestName(arg.name, fieldMap.keys());
            env.addError("E3001", arg.span, `'${ctorName}' has no field '${arg.name}'`, closest !== null ? `Did you mean \`${closest}\`?` : `Valid fields: ${fields.map((f) => f.name).join(", ")}.`);
            env.checkExpr(arg.value, scope, null);
        }
        else {
            const vt = env.checkExpr(arg.value, scope, ft);
            if (!typesEqual(ft, vt)) {
                env.addError("E3010", arg.value.span, `Field '${arg.name}' type mismatch in '${ctorName}'`, `Expected ${typeToString(ft)}, got ${typeToString(vt)}.`, typeToString(ft), typeToString(vt));
            }
        }
    }
    for (const f of fields) {
        if (!seen.has(f.name)) {
            env.addError("E3010", span, `Missing required field '${f.name}' in '${ctorName}(...)'`, `Add \`${f.name}: ...\`.`);
        }
    }
}
//# sourceMappingURL=call_checker.js.map
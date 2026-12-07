import { T_BOOL, T_FLOAT, T_INT, T_JSON, T_STR, T_UNIT, tList, tMap, tOption, tResult, } from "../typecheck/types.js";
export const STDLIB_NAMESPACES = new Set([
    "Io",
    "Time",
    "Http",
    "Str",
    "List",
    "Map",
    "Result",
    "Option",
    "Json",
    "Math",
    "Int",
    "Float",
]);
export const LIST_METHODS = [
    "len",
    "is_empty",
    "get",
    "first",
    "last",
    "push",
    "concat",
    "reverse",
    "take",
    "drop",
    "contains",
    "unique",
    "filter",
    "map",
    "flat_map",
    "fold",
    "find",
    "any",
    "all",
    "sort_by",
    "sum",
    "sum_float",
];
export const MAP_METHODS = [
    "len",
    "is_empty",
    "get",
    "set",
    "remove",
    "has",
    "keys",
    "values",
    "entries",
    "merge",
];
export const RESULT_METHODS = [
    "is_ok",
    "is_err",
    "unwrap_or",
    "unwrap_or_else",
    "map",
    "map_err",
    "and_then",
    "to_option",
];
export const OPTION_METHODS = [
    "is_some",
    "is_none",
    "unwrap_or",
    "map",
    "and_then",
    "ok_or",
];
export const FIXED_STDLIB_METHODS = {
    Io: [{ name: "println", params: [T_STR], returnType: T_UNIT, isIo: true }],
    Time: [
        { name: "sleep_ms", params: [T_INT], returnType: T_UNIT, isIo: true },
        { name: "now_ms", params: [], returnType: T_INT, isIo: true },
        { name: "monotonic_ms", params: [], returnType: T_INT, isIo: true },
        { name: "format_iso_utc", params: [T_INT], returnType: T_STR, isIo: false },
        { name: "parse_iso_utc", params: [T_STR], returnType: tResult(T_INT, T_STR), isIo: false },
        { name: "format_duration_ms", params: [T_INT], returnType: T_STR, isIo: false },
    ],
    Http: [
        { name: "get", params: [T_STR], returnType: tResult(T_STR, T_STR), isIo: true },
    ],
    Str: [
        { name: "len", params: [T_STR], returnType: T_INT, isIo: false },
        { name: "is_empty", params: [T_STR], returnType: T_BOOL, isIo: false },
        { name: "trim", params: [T_STR], returnType: T_STR, isIo: false },
        { name: "to_lower", params: [T_STR], returnType: T_STR, isIo: false },
        { name: "to_upper", params: [T_STR], returnType: T_STR, isIo: false },
        { name: "split", params: [T_STR, T_STR], returnType: tList(T_STR), isIo: false },
        { name: "join", params: [tList(T_STR), T_STR], returnType: T_STR, isIo: false },
        { name: "contains", params: [T_STR, T_STR], returnType: T_BOOL, isIo: false },
        { name: "starts_with", params: [T_STR, T_STR], returnType: T_BOOL, isIo: false },
        { name: "ends_with", params: [T_STR, T_STR], returnType: T_BOOL, isIo: false },
        { name: "replace", params: [T_STR, T_STR, T_STR], returnType: T_STR, isIo: false },
        { name: "repeat", params: [T_STR, T_INT], returnType: T_STR, isIo: false },
        { name: "slice", params: [T_STR, T_INT, T_INT], returnType: T_STR, isIo: false },
        { name: "index_of", params: [T_STR, T_STR], returnType: tOption(T_INT), isIo: false },
        { name: "pad_start", params: [T_STR, T_INT, T_STR], returnType: T_STR, isIo: false },
        { name: "lines", params: [T_STR], returnType: tList(T_STR), isIo: false },
    ],
    Json: [
        { name: "parse", params: [T_STR], returnType: tResult(T_JSON, T_STR), isIo: false },
        { name: "stringify", params: [T_JSON], returnType: T_STR, isIo: false },
        { name: "has", params: [T_JSON, T_STR], returnType: T_BOOL, isIo: false },
        { name: "keys", params: [T_JSON], returnType: tList(T_STR), isIo: false },
        { name: "get_str", params: [T_JSON, T_STR], returnType: tResult(T_STR, T_STR), isIo: false },
        { name: "get_int", params: [T_JSON, T_STR], returnType: tResult(T_INT, T_STR), isIo: false },
        { name: "get_float", params: [T_JSON, T_STR], returnType: tResult(T_FLOAT, T_STR), isIo: false },
        { name: "get_bool", params: [T_JSON, T_STR], returnType: tResult(T_BOOL, T_STR), isIo: false },
        {
            name: "get_opt_str",
            params: [T_JSON, T_STR],
            returnType: tResult(tOption(T_STR), T_STR),
            isIo: false,
        },
        { name: "get_obj", params: [T_JSON, T_STR], returnType: tResult(T_JSON, T_STR), isIo: false },
        {
            name: "get_str_list",
            params: [T_JSON, T_STR],
            returnType: tResult(tList(T_STR), T_STR),
            isIo: false,
        },
        {
            name: "get_int_list",
            params: [T_JSON, T_STR],
            returnType: tResult(tList(T_INT), T_STR),
            isIo: false,
        },
        { name: "encode_str", params: [T_STR], returnType: T_STR, isIo: false },
        { name: "from_str_map", params: [tMap(T_STR, T_STR)], returnType: T_STR, isIo: false },
        { name: "from_int_map", params: [tMap(T_STR, T_INT)], returnType: T_STR, isIo: false },
    ],
    Math: [
        { name: "abs_int", params: [T_INT], returnType: T_INT, isIo: false },
        { name: "min_int", params: [T_INT, T_INT], returnType: T_INT, isIo: false },
        { name: "max_int", params: [T_INT, T_INT], returnType: T_INT, isIo: false },
        { name: "clamp_int", params: [T_INT, T_INT, T_INT], returnType: T_INT, isIo: false },
        { name: "pow_int", params: [T_INT, T_INT], returnType: T_INT, isIo: false },
        { name: "gcd", params: [T_INT, T_INT], returnType: T_INT, isIo: false },
        { name: "abs_float", params: [T_FLOAT], returnType: T_FLOAT, isIo: false },
        { name: "min_float", params: [T_FLOAT, T_FLOAT], returnType: T_FLOAT, isIo: false },
        { name: "max_float", params: [T_FLOAT, T_FLOAT], returnType: T_FLOAT, isIo: false },
        { name: "clamp_float", params: [T_FLOAT, T_FLOAT, T_FLOAT], returnType: T_FLOAT, isIo: false },
        { name: "floor", params: [T_FLOAT], returnType: T_INT, isIo: false },
        { name: "ceil", params: [T_FLOAT], returnType: T_INT, isIo: false },
        { name: "round", params: [T_FLOAT], returnType: T_INT, isIo: false },
        { name: "sqrt", params: [T_FLOAT], returnType: tResult(T_FLOAT, T_STR), isIo: false },
    ],
    Int: [
        { name: "parse", params: [T_STR], returnType: tResult(T_INT, T_STR), isIo: false },
    ],
    Float: [
        { name: "parse", params: [T_STR], returnType: tResult(T_FLOAT, T_STR), isIo: false },
    ],
};
export function findFixedStdlibMethod(namespace, method) {
    const list = FIXED_STDLIB_METHODS[namespace];
    if (list === undefined)
        return null;
    return list.find((m) => m.name === method) ?? null;
}
export function isStdlibIoCall(namespace, method) {
    const fixed = findFixedStdlibMethod(namespace, method);
    return fixed !== null ? fixed.isIo : false;
}
export function getNamespaceMethodNames(namespace) {
    if (namespace === "List")
        return LIST_METHODS;
    if (namespace === "Map")
        return MAP_METHODS;
    if (namespace === "Result")
        return RESULT_METHODS;
    if (namespace === "Option")
        return OPTION_METHODS;
    const list = FIXED_STDLIB_METHODS[namespace];
    return list !== undefined ? list.map((m) => m.name) : [];
}
//# sourceMappingURL=catalog.js.map
export const PY_STDLIB_BODY = `
__KD_EPOCH_UTC = __kd_dt.datetime(1970, 1, 1, tzinfo=__kd_dt.timezone.utc)
__KD_ISO_UTC_RE = __kd_re.compile(r"^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2}):(\\d{2})(?:\\.(\\d{1,3}))?Z$")


def __kd_io_println(s: str) -> None:
    print(s)


def __kd_time_sleep_ms(ms: int) -> None:
    if ms > 0:
        __kd_time.sleep(ms / 1000.0)


def __kd_time_now_ms() -> int:
    return int(__kd_time.time() * 1000)


def __kd_time_monotonic_ms() -> int:
    return __kd_time.monotonic_ns() // 1_000_000


def __kd_time_format_iso_utc(ms: int) -> str:
    dt = __KD_EPOCH_UTC + __kd_dt.timedelta(milliseconds=ms)
    return f"{dt.year:04d}-{dt.month:02d}-{dt.day:02d}T{dt.hour:02d}:{dt.minute:02d}:{dt.second:02d}.{dt.microsecond // 1000:03d}Z"


def __kd_time_parse_iso_utc(iso: str) -> __KdOk | __KdErr:
    m = __KD_ISO_UTC_RE.match(iso)
    if not m:
        return Err("invalid ISO-8601 UTC timestamp")
    year = int(m.group(1))
    month = int(m.group(2))
    day = int(m.group(3))
    hour = int(m.group(4))
    minute = int(m.group(5))
    second = int(m.group(6))
    ms = int(m.group(7).ljust(3, "0")) if m.group(7) is not None else 0
    try:
        dt = __kd_dt.datetime(year, month, day, hour, minute, second, tzinfo=__kd_dt.timezone.utc)
    except ValueError:
        return Err("invalid ISO-8601 UTC timestamp")
    delta = dt - __KD_EPOCH_UTC
    epoch_ms = (delta.days * 86400 + delta.seconds) * 1000 + ms
    return Ok(epoch_ms)


def __kd_time_format_duration_ms(ms: int) -> str:
    if ms == 0:
        return "0ms"
    if ms < 0:
        return "-" + __kd_time_format_duration_ms(-ms)
    rem = ms
    d, rem = divmod(rem, 86_400_000)
    h, rem = divmod(rem, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms_rem = divmod(rem, 1_000)
    parts: list[str] = []
    if d > 0:
        parts.append(f"{d}d")
    if h > 0:
        parts.append(f"{h}h")
    if m > 0:
        parts.append(f"{m}m")
    if s > 0:
        parts.append(f"{s}s")
    if ms_rem > 0:
        parts.append(f"{ms_rem}ms")
    return " ".join(parts)


def __kd_http_get(url: str) -> __KdOk | __KdErr:
    try:
        with __kd_urllib.urlopen(url) as resp:
            status = getattr(resp, "status", 200)
            if status < 200 or status >= 300:
                return Err(f"HTTP {status}")
            return Ok(resp.read().decode("utf-8"))
    except Exception as exc:
        return Err(str(exc))


def __kd_str_len(s: str) -> int:
    return len(s)


def __kd_str_is_empty(s: str) -> bool:
    return len(s) == 0


def __kd_str_trim(s: str) -> str:
    return s.strip()


def __kd_str_to_lower(s: str) -> str:
    return s.lower()


def __kd_str_to_upper(s: str) -> str:
    return s.upper()


def __kd_str_split(s: str, sep: str) -> list[str]:
    return list(s) if sep == "" else s.split(sep)


def __kd_str_join(xs: list[str], sep: str) -> str:
    return sep.join(xs)


def __kd_str_contains(s: str, sub: str) -> bool:
    return sub in s


def __kd_str_starts_with(s: str, p: str) -> bool:
    return s.startswith(p)


def __kd_str_ends_with(s: str, p: str) -> bool:
    return s.endswith(p)


def __kd_str_replace(s: str, old: str, new: str) -> str:
    return s.replace(old, new)


def __kd_str_repeat(s: str, count: int) -> str:
    return "" if count <= 0 else s * count


def __kd_str_slice(s: str, start: int, end: int) -> str:
    n = len(s)
    lo = max(0, min(n, start))
    hi = max(lo, min(n, end))
    return s[lo:hi]


def __kd_str_index_of(s: str, sub: str) -> __KdSome | __KdNone:
    idx = s.find(sub)
    return NoneVal if idx < 0 else Some(idx)


def __kd_str_pad_start(s: str, width: int, fill: str) -> str:
    if len(s) >= width or len(fill) == 0:
        return s
    need = width - len(s)
    flen = len(fill)
    pad = "".join(fill[i % flen] for i in range(need))
    return pad + s


def __kd_str_lines(s: str) -> list[str]:
    if len(s) == 0:
        return []
    norm = s.replace("\\r\\n", "\\n")
    body = norm[:-1] if norm.endswith("\\n") else norm
    return body.split("\\n")


def __kd_list_len(xs: list[Any]) -> int:
    return len(xs)


def __kd_list_is_empty(xs: list[Any]) -> bool:
    return len(xs) == 0


def __kd_list_get(xs: list[_T], i: int) -> __KdSome | __KdNone:
    return Some(xs[i]) if 0 <= i < len(xs) else NoneVal


def __kd_list_first(xs: list[_T]) -> __KdSome | __KdNone:
    return Some(xs[0]) if len(xs) > 0 else NoneVal


def __kd_list_last(xs: list[_T]) -> __KdSome | __KdNone:
    return Some(xs[-1]) if len(xs) > 0 else NoneVal


def __kd_list_push(xs: list[_T], v: _T) -> list[_T]:
    return [*xs, v]


def __kd_list_concat(xs: list[_T], ys: list[_T]) -> list[_T]:
    return [*xs, *ys]


def __kd_list_reverse(xs: list[_T]) -> list[_T]:
    return list(reversed(xs))


def __kd_list_take(xs: list[_T], n: int) -> list[_T]:
    return [] if n <= 0 else xs[:n]


def __kd_list_drop(xs: list[_T], n: int) -> list[_T]:
    return list(xs) if n <= 0 else xs[n:]


def __kd_list_contains(xs: list[_T], item: _T) -> bool:
    return any(x == item for x in xs)


def __kd_list_unique(xs: list[_T]) -> list[_T]:
    out: list[_T] = []
    for x in xs:
        if not any(y == x for y in out):
            out.append(x)
    return out


def __kd_list_filter(xs: list[_T], pred: Callable[[_T], bool]) -> list[_T]:
    return [x for x in xs if pred(x)]


def __kd_list_map(xs: list[_T], f: Callable[[_T], _U]) -> list[_U]:
    return [f(x) for x in xs]


def __kd_list_flat_map(xs: list[_T], f: Callable[[_T], list[_U]]) -> list[_U]:
    out: list[_U] = []
    for x in xs:
        out.extend(f(x))
    return out


def __kd_list_fold(xs: list[_T], init: _U, f: Callable[[_U, _T], _U]) -> _U:
    acc = init
    for x in xs:
        acc = f(acc, x)
    return acc


def __kd_list_find(xs: list[_T], pred: Callable[[_T], bool]) -> __KdSome | __KdNone:
    for x in xs:
        if pred(x):
            return Some(x)
    return NoneVal


def __kd_list_any(xs: list[_T], pred: Callable[[_T], bool]) -> bool:
    return any(pred(x) for x in xs)


def __kd_list_all(xs: list[_T], pred: Callable[[_T], bool]) -> bool:
    return all(pred(x) for x in xs)


def __kd_list_sort_by(xs: list[_T], key_fn: Callable[[_T], Any]) -> list[_T]:
    return sorted(xs, key=key_fn)


def __kd_list_sum(xs: list[int]) -> int:
    return sum(xs)


def __kd_list_sum_float(xs: list[float]) -> float:
    s = float(sum(xs))
    return 0.0 if s == 0.0 else s


def __kd_map_len(m: dict[_K, _V]) -> int:
    return len(m)


def __kd_map_is_empty(m: dict[_K, _V]) -> bool:
    return len(m) == 0


def __kd_map_get(m: dict[_K, _V], k: _K) -> __KdSome | __KdNone:
    return Some(m[k]) if k in m else NoneVal


def __kd_map_set(m: dict[_K, _V], k: _K, v: _V) -> dict[_K, _V]:
    nxt = dict(m)
    nxt[k] = v
    return nxt


def __kd_map_remove(m: dict[_K, _V], k: _K) -> dict[_K, _V]:
    nxt = dict(m)
    nxt.pop(k, None)
    return nxt


def __kd_map_has(m: dict[_K, _V], k: _K) -> bool:
    return k in m


def __kd_map_keys(m: dict[_K, _V]) -> list[_K]:
    return list(m.keys())


def __kd_map_values(m: dict[_K, _V]) -> list[_V]:
    return list(m.values())


def __kd_map_entries(m: dict[_K, _V]) -> list[__KdEntry]:
    return [__KdEntry(key=k, val=v) for k, v in m.items()]


def __kd_map_merge(a: dict[_K, _V], b: dict[_K, _V]) -> dict[_K, _V]:
    nxt = dict(a)
    nxt.update(b)
    return nxt


def __kd_result_is_ok(r: __KdOk | __KdErr) -> bool:
    return r._kd_tag == "Ok"


def __kd_result_is_err(r: __KdOk | __KdErr) -> bool:
    return r._kd_tag == "Err"


def __kd_result_unwrap_or(r: __KdOk | __KdErr, fb: _T) -> Any:
    return r.value if r._kd_tag == "Ok" else fb


def __kd_result_unwrap_or_else(r: __KdOk | __KdErr, f: Callable[[Any], _T]) -> Any:
    return r.value if r._kd_tag == "Ok" else f(r.error)


def __kd_result_map(r: __KdOk | __KdErr, f: Callable[[Any], _U]) -> __KdOk | __KdErr:
    return Ok(f(r.value)) if r._kd_tag == "Ok" else r


def __kd_result_map_err(r: __KdOk | __KdErr, f: Callable[[Any], Any]) -> __KdOk | __KdErr:
    return Err(f(r.error)) if r._kd_tag == "Err" else r


def __kd_result_and_then(r: __KdOk | __KdErr, f: Callable[[Any], __KdOk | __KdErr]) -> __KdOk | __KdErr:
    return f(r.value) if r._kd_tag == "Ok" else r


def __kd_result_to_option(r: __KdOk | __KdErr) -> __KdSome | __KdNone:
    return Some(r.value) if r._kd_tag == "Ok" else NoneVal


def __kd_option_is_some(o: __KdSome | __KdNone) -> bool:
    return o._kd_tag == "Some"


def __kd_option_is_none(o: __KdSome | __KdNone) -> bool:
    return o._kd_tag == "None"


def __kd_option_unwrap_or(o: __KdSome | __KdNone, fb: _T) -> Any:
    return o.value if o._kd_tag == "Some" else fb


def __kd_option_map(o: __KdSome | __KdNone, f: Callable[[Any], _U]) -> __KdSome | __KdNone:
    return Some(f(o.value)) if o._kd_tag == "Some" else NoneVal


def __kd_option_and_then(o: __KdSome | __KdNone, f: Callable[[Any], __KdSome | __KdNone]) -> __KdSome | __KdNone:
    return f(o.value) if o._kd_tag == "Some" else NoneVal


def __kd_option_ok_or(o: __KdSome | __KdNone, err: _E) -> __KdOk | __KdErr:
    return Ok(o.value) if o._kd_tag == "Some" else Err(err)


def __kd_json_parse(raw: str) -> __KdOk | __KdErr:
    try:
        parsed = __kd_json.loads(raw)
    except Exception:
        return Err("invalid JSON")
    if not isinstance(parsed, dict):
        return Err("expected JSON object")
    return Ok(parsed)


def __kd_json_canon_val(v: Any) -> Any:
    if isinstance(v, list):
        return [__kd_json_canon_val(x) for x in v]
    if isinstance(v, dict):
        return {k: __kd_json_canon_val(v[k]) for k in sorted(v.keys())}
    if isinstance(v, float) and __kd_math.isfinite(v) and v.is_integer():
        iv = int(v)
        if -__KD_MAX_SAFE_INT <= iv <= __KD_MAX_SAFE_INT:
            return iv
    return v


def __kd_json_stringify(obj: dict[str, Any]) -> str:
    return __kd_json.dumps(__kd_json_canon_val(obj), ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def __kd_json_has(obj: dict[str, Any], key: str) -> bool:
    return key in obj and obj[key] is not None


def __kd_json_keys(obj: dict[str, Any]) -> list[str]:
    return sorted(obj.keys())


def __kd_json_get_str(obj: dict[str, Any], key: str) -> __KdOk | __KdErr:
    if key not in obj:
        return Err(f"missing field '{key}'")
    val = obj[key]
    if not isinstance(val, str):
        return Err(f"field '{key}' must be Str")
    return Ok(val)


def __kd_json_get_int(obj: dict[str, Any], key: str) -> __KdOk | __KdErr:
    if key not in obj:
        return Err(f"missing field '{key}'")
    val = obj[key]
    if isinstance(val, bool) or not isinstance(val, int) or val < -__KD_MAX_SAFE_INT or val > __KD_MAX_SAFE_INT:
        return Err(f"field '{key}' must be Int")
    return Ok(val)


def __kd_json_get_float(obj: dict[str, Any], key: str) -> __KdOk | __KdErr:
    if key not in obj:
        return Err(f"missing field '{key}'")
    val = obj[key]
    if isinstance(val, bool) or not isinstance(val, (int, float)) or not __kd_math.isfinite(float(val)):
        return Err(f"field '{key}' must be Float")
    f = float(val)
    return Ok(0.0 if f == 0.0 else f)


def __kd_json_get_bool(obj: dict[str, Any], key: str) -> __KdOk | __KdErr:
    if key not in obj:
        return Err(f"missing field '{key}'")
    val = obj[key]
    if not isinstance(val, bool):
        return Err(f"field '{key}' must be Bool")
    return Ok(val)


def __kd_json_get_opt_str(obj: dict[str, Any], key: str) -> __KdOk | __KdErr:
    if key not in obj or obj[key] is None:
        return Ok(NoneVal)
    val = obj[key]
    if not isinstance(val, str):
        return Err(f"field '{key}' must be Str")
    return Ok(Some(val))


def __kd_json_get_obj(obj: dict[str, Any], key: str) -> __KdOk | __KdErr:
    if key not in obj:
        return Err(f"missing field '{key}'")
    val = obj[key]
    if not isinstance(val, dict):
        return Err(f"field '{key}' must be Object")
    return Ok(val)


def __kd_json_get_str_list(obj: dict[str, Any], key: str) -> __KdOk | __KdErr:
    if key not in obj:
        return Err(f"missing field '{key}'")
    val = obj[key]
    if not isinstance(val, list) or not all(isinstance(x, str) for x in val):
        return Err(f"field '{key}' must be List[Str]")
    return Ok(list(val))


def __kd_json_get_int_list(obj: dict[str, Any], key: str) -> __KdOk | __KdErr:
    if key not in obj:
        return Err(f"missing field '{key}'")
    val = obj[key]
    if not isinstance(val, list) or not all((not isinstance(x, bool)) and isinstance(x, int) and -__KD_MAX_SAFE_INT <= x <= __KD_MAX_SAFE_INT for x in val):
        return Err(f"field '{key}' must be List[Int]")
    return Ok(list(val))


def __kd_json_encode_str(s: str) -> str:
    return __kd_json.dumps(s, ensure_ascii=False)


def __kd_json_from_str_map(m: dict[str, str]) -> str:
    return __kd_json.dumps(m, ensure_ascii=False, separators=(",", ":"))


def __kd_json_from_int_map(m: dict[str, int]) -> str:
    return __kd_json.dumps(m, ensure_ascii=False, separators=(",", ":"))


def __kd_math_abs_int(x: int) -> int:
    return abs(x)


def __kd_math_min_int(a: int, b: int) -> int:
    return min(a, b)


def __kd_math_max_int(a: int, b: int) -> int:
    return max(a, b)


def __kd_math_clamp_int(x: int, lo: int, hi: int) -> int:
    return min(max(x, lo), hi)


def __kd_math_pow_int(base: int, exp: int) -> int:
    if exp < 0:
        raise ValueError("Negative exponent in Math.pow_int")
    r = base ** exp
    if r < -__KD_MAX_SAFE_INT or r > __KD_MAX_SAFE_INT:
        raise OverflowError("Integer overflow in Math.pow_int")
    return r


def __kd_math_gcd(a: int, b: int) -> int:
    return __kd_math.gcd(a, b)


def __kd_math_abs_float(x: float) -> float:
    r = abs(x)
    return 0.0 if r == 0.0 else r


def __kd_math_min_float(a: float, b: float) -> float:
    r = min(a, b)
    return 0.0 if r == 0.0 else r


def __kd_math_max_float(a: float, b: float) -> float:
    r = max(a, b)
    return 0.0 if r == 0.0 else r


def __kd_math_clamp_float(x: float, lo: float, hi: float) -> float:
    return __kd_math_min_float(__kd_math_max_float(x, lo), hi)


def __kd_math_floor(x: float) -> int:
    return __kd_math.floor(x)


def __kd_math_ceil(x: float) -> int:
    return __kd_math.ceil(x)


def __kd_math_round(x: float) -> int:
    return __kd_math.floor(x + 0.5) if x >= 0.0 else __kd_math.ceil(x - 0.5)


def __kd_math_sqrt(x: float) -> __KdOk | __KdErr:
    if x < 0.0:
        return Err("sqrt of negative Float")
    r = __kd_math.sqrt(x)
    return Ok(0.0 if r == 0.0 else r)


__KD_INT_RE = __kd_re.compile(r"^[+-]?\\d+$")
__KD_FLOAT_RE = __kd_re.compile(r"^[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?$")


def __kd_int_parse(s: str) -> __KdOk | __KdErr:
    t = s.strip()
    if not __KD_INT_RE.match(t):
        return Err(f"invalid Int: '{s}'")
    n = int(t)
    if n < -__KD_MAX_SAFE_INT or n > __KD_MAX_SAFE_INT:
        return Err(f"invalid Int: '{s}'")
    return Ok(n)


def __kd_float_parse(s: str) -> __KdOk | __KdErr:
    t = s.strip()
    if not __KD_FLOAT_RE.match(t):
        return Err(f"invalid Float: '{s}'")
    n = float(t)
    if not __kd_math.isfinite(n):
        return Err(f"invalid Float: '{s}'")
    return Ok(0.0 if n == 0.0 else n)
`;
//# sourceMappingURL=py_stdlib.js.map
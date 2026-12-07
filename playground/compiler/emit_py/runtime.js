import { PY_STDLIB_BODY } from "../stdlib/py_stdlib.js";
const PY_CORE_BODY = `# Kodo v0.1 Python 3.10+ Runtime Prelude
from __future__ import annotations
from dataclasses import dataclass, replace as __kd_dc_replace
import datetime as __kd_dt
import json as __kd_json
import math as __kd_math
import re as __kd_re
import sys as __kd_sys
import time as __kd_time
from typing import Any, Callable, TypeVar
import urllib.request as __kd_urllib

if hasattr(__kd_sys.stdout, "reconfigure"):
    __kd_sys.stdout.reconfigure(encoding="utf-8", newline="\\n")

_T = TypeVar("_T")
_U = TypeVar("_U")
_K = TypeVar("_K")
_V = TypeVar("_V")
_E = TypeVar("_E")


@dataclass(frozen=True)
class __KdOk:
    value: Any
    _kd_tag: str = "Ok"


@dataclass(frozen=True)
class __KdErr:
    error: Any
    _kd_tag: str = "Err"


@dataclass(frozen=True)
class __KdSome:
    value: Any
    _kd_tag: str = "Some"


@dataclass(frozen=True)
class __KdNone:
    _kd_tag: str = "None"


@dataclass(frozen=True)
class __KdEntry:
    key: Any
    val: Any


Ok = __KdOk
Err = __KdErr
Some = __KdSome
NoneVal = __KdNone()

__KD_MAX_SAFE_INT = 9007199254740991


def __kd_idiv(a: int, b: int) -> int:
    if b == 0:
        raise ZeroDivisionError("Division by zero")
    return a // b


def __kd_imod(a: int, b: int) -> int:
    if b == 0:
        raise ZeroDivisionError("Modulo by zero")
    return a % b


def __kd_fdiv(a: float, b: float) -> float:
    if b == 0.0:
        raise ZeroDivisionError("Division by zero")
    return a / b


def __kd_fmt_float(x: float) -> str:
    if x == 0.0:
        return "0.0"
    if __kd_math.isfinite(x) and x.is_integer():
        return f"{int(x)}.0"
    return str(x)


def __kd_fmt(v: Any, is_float: bool = False) -> str:
    if isinstance(v, bool):
        return "true" if v else "false"
    if is_float or isinstance(v, float):
        return __kd_fmt_float(float(v))
    if v is None:
        return "()"
    return str(v)
`;
export const PY_RUNTIME_PRELUDE = `${PY_CORE_BODY}${PY_STDLIB_BODY}`;
//# sourceMappingURL=runtime.js.map
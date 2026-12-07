from dataclasses import dataclass, replace


@dataclass(frozen=True)
class AppCfg:
    host: str
    port: int
    debug: bool


def merge_cfg(base: AppCfg, overrides: dict[str, str]) -> AppCfg | str:
    host = overrides.get("host", base.host)
    port = base.port
    if "port" in overrides:
        raw_p = overrides["port"]
        try:
            port = int(raw_p.strip())
        except ValueError:
            return f"invalid Int: '{raw_p}'"
    debug = overrides["debug"] == "true" if "debug" in overrides else base.debug
    return replace(base, host=host, port=port, debug=debug)


def main() -> None:
    def_cfg = AppCfg(host="localhost", port=8080, debug=False)
    envs = [{"port": "9090", "debug": "true"}, {"port": "bad"}]
    for env in envs:
        res = merge_cfg(def_cfg, env)
        if isinstance(res, str):
            print(f"ERR:{res}")
        else:
            print(f"{res.host}:{res.port}:{str(res.debug).lower()}")


if __name__ == "__main__":
    main()

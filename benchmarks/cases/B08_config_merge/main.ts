interface AppCfg { readonly host: string; readonly port: number; readonly debug: boolean }

function mergeCfg(base: AppCfg, overrides: ReadonlyMap<string, string>): AppCfg | string {
  const host = overrides.get("host") ?? base.host;
  let port = base.port;
  const rawPort = overrides.get("port");
  if (rawPort !== undefined) {
    const t = rawPort.trim();
    if (!/^[+-]?\d+$/.test(t)) return `invalid Int: '${rawPort}'`;
    port = Number(t);
  }
  const rawDebug = overrides.get("debug");
  const debug = rawDebug !== undefined ? rawDebug === "true" : base.debug;
  return { ...base, host, port, debug };
}

function main(): void {
  const defCfg: AppCfg = { host: "localhost", port: 8080, debug: false };
  const envs = [new Map([["port", "9090"], ["debug", "true"]]), new Map([["port", "bad"]])];
  for (const env of envs) {
    const res = mergeCfg(defCfg, env);
    console.log(typeof res === "string" ? `ERR:${res}` : `${res.host}:${res.port}:${res.debug}`);
  }
}

main();

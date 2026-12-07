# Contributing to Kodo

Thank you for helping improve **Kodo**!

## Core Engineering Rules

1. **Zero Heavy Runtime Dependencies:** Keep `"dependencies"` empty so the core compiler (`lexer`, `parser`, `typecheck`, `emit_ts`, `emit_py`, `fmt`) runs cleanly in both Node.js and browsers.
2. **Modular File Size (`<= 60 KB`):** Keep each TypeScript source file in `src/` under 60 KB. Split large subsystems into focused helper modules.
3. **Cross-Target Parity:** Any language feature or standard library function must behave identically on both TypeScript/Node (`emit_ts`) and Python 3.10+ (`emit_py`), verified with byte-for-byte parity tests in `tests/parity.test.js`.
4. **Honest Benchmarks:** Never fabricate or estimate benchmark numbers. Always regenerate measurements with `npm run bench`.
5. **Security Hygiene:** Never use `eval`, `new Function`, shell string interpolation (`exec`), or `innerHTML` in CLI or Playground code.

## Local Development Workflow

```bash
npm install
npm run check
npm run build
npm run build:playground
npm test
```

If you modify `src/`, `examples/`, or `playground/`, make sure all tests pass and run `npm run build:playground` before opening a pull request.

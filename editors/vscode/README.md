# Kodo Language Extension for VS Code

Official VS Code extension for the **Kodo** (`.kd`) programming language.

## Features

- **Syntax Highlighting** (`syntaxes/kodo.tmLanguage.json`): Highlights declarations (`fn`, `let`, `mut`, `struct`, `enum`, `type`, `pub`, `import`, `with`), control flow (`if`, `else`, `match`, `for`, `in`, `while`, `ret`), word operators (`and`, `or`, `not`, `div`), `!io` effects, pipe `|>`, ranges (`..`, `..=`), map literals (`#{...}`), nested `/* ... */` comments, and interpolated strings (`"Hello {name}"`).
- **Editing Ergonomics** (`language-configuration.json`): Auto-closing `{}` / `[]` / `()` / `""`, `Ctrl+/` line and block comments, and block auto-indentation.
- **Snippets** (`snippets/kodo.json`): `fn`, `fnio`, `main`, `struct`, `enum`, `match`, `matchres`, `matchopt`, `if`, `ife`, `for`, `forr`, `while`, `let`, `mut`, `pipe`, `ok`, `err`, `map`.
- **Built-in Language Server (LSP) Client** (`src/lsp_client.js` -> `dist/lsp/server.js` / `kodo lsp`): Connects over JSON-RPC 2.0 stdio (`shell: false`) for real-time diagnostics on edit, Hover type inspection, dot-completion (`Str.`, `List.`, struct fields, lexical variables), Go-to-definition (`F12`), scope-safe Rename symbol (`F2`), and canonical document Formatting (`Shift+Alt+F`).
- **CLI Diagnostics Fallback** (`src/diagnostics_bridge.js`): Falls back cleanly to `kodo check <file> --json` if LSP is disabled (`kodo.useLsp: false`).

## Installation

### Option 1: Install from `.vsix`

1. Build the Kodo CLI in the repository root if you are running from source:
   ```bash
   npm run build
   ```
2. Install the packaged extension:
   ```bash
   code --install-extension editors/vscode/kodo-lang-0.1.0.vsix
   ```

### Option 2: Run in Extension Development Host

1. Open `editors/vscode/` in VS Code.
2. Press `F5` to launch a VS Code Extension Development Host window.
3. Open any `.kd` file (for example `examples/01_fibonacci/main.kd`).

### Rebuild the `.vsix` Package

```bash
cd editors/vscode
npx --yes @vscode/vsce package --no-dependencies --out kodo-lang-0.1.0.vsix
```

## Configuration

| Setting | Default | Description |
|---|---|---|
| `kodo.useLsp` | `true` | Connect directly to the Kodo Language Server (`dist/lsp/server.js` or `kodo lsp`). |
| `kodo.lspPath` | `""` | Optional explicit path to `dist/lsp/server.js`. |
| `kodo.cliPath` | `""` | Path to `dist/cli/main.js` or `kodo` binary. Empty auto-detects workspace `dist/cli/main.js`, then falls back to `kodo` on `PATH`. |
| `kodo.nodePath` | `"node"` | Node.js executable used when `kodo.cliPath` or workspace CLI is a `.js` file. |
| `kodo.checkOnSave` | `true` | Automatically run `kodo check --json` on save. |
| `kodo.checkOnOpen` | `true` | Automatically run `kodo check --json` when opening a `.kd` file. |
| `kodo.timeoutMs` | `8000` | CLI timeout in milliseconds per check or format invocation. |

## Commands

- `Kodo: Check Current File` (`kodo.checkFile`)
- `Kodo: Format Current File` (`kodo.formatFile`)

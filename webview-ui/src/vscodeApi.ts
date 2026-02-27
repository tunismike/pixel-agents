/**
 * Legacy shim — kept so existing imports don't break during migration.
 *
 * In VS Code mode, this calls acquireVsCodeApi() as before.
 * In standalone mode, this file is never imported (standalone entry
 * creates the bridge directly).
 */
declare function acquireVsCodeApi(): { postMessage(msg: unknown): void }

export const vscode = acquireVsCodeApi()

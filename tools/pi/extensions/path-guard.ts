import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import type { ExtensionAPI, ToolCallEvent } from "@earendil-works/pi-coding-agent"

const SENSITIVE_TEXT =
  /(^|[\s"'`$(){}<>|&;=,:\/\\*?])(?:\.env(?:\.[^\s"'`$(){}<>|&;=,:\/\\]+)?|\.extra|\.aws|\.ssh|secrets)(?=$|[\s"'`$(){}<>|&;=,:\/\\*?])/i

const FILE_TOOLS = new Set(["read", "edit", "write", "grep", "find", "ls"])
const DEFAULT_PATH_TOOLS = new Set(["grep", "find", "ls"])
const SEARCH_FIELDS: Record<string, string[]> = { grep: ["glob"], find: ["pattern"] }
const SHELL_TOOLS = new Set(["bash", "powershell"])
const PATH_KEYS =
  /^(?:path|paths|file|files|filename|file_?name|file_?path|directory|dir|folder|cwd|workdir|command|cmd|script|glob|target|source|destination)$/i

function expandPath(input: string): string {
  let value = input
  if (/^file:\/\//i.test(value)) {
    try {
      value = fileURLToPath(value)
    } catch {}
  }
  if (value === "~") return os.homedir()
  if (value.startsWith("~/") || value.startsWith("~\\")) return path.join(os.homedir(), value.slice(2))
  return value
}

function isSensitiveAbsolute(resolved: string): boolean {
  const base = path.basename(resolved).toLowerCase()
  if (base === ".env" || base.startsWith(".env.") || base === ".extra") return true
  return resolved.split(path.sep).some((part) => {
    const lower = part.toLowerCase()
    return lower === ".aws" || lower === ".ssh" || lower === "secrets"
  })
}

function canonicalPath(resolved: string, seen = new Set<string>(), depth = 0): string {
  if (depth > 40) return resolved
  const root = path.parse(resolved).root
  const parts = resolved.slice(root.length).split(path.sep).filter(Boolean)
  let current = root || path.sep
  for (let index = 0; index < parts.length; index++) {
    const next = path.join(current, parts[index])
    try {
      const stat = fs.lstatSync(next)
      if (stat.isSymbolicLink()) {
        if (seen.has(next)) return resolved
        seen.add(next)
        const target = path.resolve(path.dirname(next), fs.readlinkSync(next))
        const remaining = parts.slice(index + 1)
        const combined = remaining.length > 0 ? path.join(target, ...remaining) : target
        return canonicalPath(combined, seen, depth + 1)
      }
      current = next
    } catch {
      return path.join(next, ...parts.slice(index + 1))
    }
  }
  return current
}

function isSensitivePath(input: string, cwd: string): boolean {
  const resolved = path.resolve(cwd, expandPath(input))
  if (isSensitiveAbsolute(resolved)) return true
  return isSensitiveAbsolute(canonicalPath(resolved))
}

function collectPathStrings(value: unknown, out: string[], keyHint?: string, depth = 0): void {
  if (depth > 5 || value === null || value === undefined) return
  if (typeof value === "string") {
    if (keyHint && PATH_KEYS.test(keyHint)) out.push(value)
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectPathStrings(item, out, keyHint, depth + 1)
    return
  }
  if (typeof value === "object") {
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      collectPathStrings(item, out, key, depth + 1)
    }
  }
}

export default function pathGuard(pi: ExtensionAPI) {
  pi.on("tool_call", (event: ToolCallEvent, ctx) => {
    const cwd = ctx.cwd
    const blocked = () => ({
      block: true,
      reason: "Access to .env/.extra files, secrets/, .aws/, or .ssh/ is blocked.",
    })

    if (FILE_TOOLS.has(event.toolName)) {
      const input = event.input as Record<string, unknown>
      for (const field of ["path", ...(SEARCH_FIELDS[event.toolName] ?? [])]) {
        let value = input[field]
        if (
          field === "path" &&
          (typeof value !== "string" || value.length === 0) &&
          DEFAULT_PATH_TOOLS.has(event.toolName)
        ) {
          value = "."
        }
        if (typeof value !== "string" || value.length === 0) continue
        if (SENSITIVE_TEXT.test(value) || isSensitivePath(value, cwd)) return blocked()
      }
      return
    }

    if (SHELL_TOOLS.has(event.toolName)) {
      if (isSensitivePath(".", cwd)) return blocked()
      const input = event.input as Record<string, unknown>
      if (typeof input.command === "string" && SENSITIVE_TEXT.test(input.command)) return blocked()
      return
    }

    const strings: string[] = []
    collectPathStrings(event.input, strings)
    if (strings.some((text) => SENSITIVE_TEXT.test(text) || isSensitivePath(text, cwd))) {
      return blocked()
    }
  })
}

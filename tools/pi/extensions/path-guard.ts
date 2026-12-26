import * as fs from "node:fs"
import * as path from "node:path"
import type { ExtensionAPI, ToolCallEvent } from "@earendil-works/pi-coding-agent"

const SENSITIVE_TEXT =
  /(^|[\s"'`$(){}<>|&;=,:\/\\*?])(?:\.env(?:\.[^\s"'`$(){}<>|&;=,:\/\\]+)?|\.extra|\.aws|\.ssh|secrets)(?=$|[\s"'`$(){}<>|&;=,:\/\\*?])/

const FILE_TOOLS = new Set(["read", "edit", "write", "grep", "find", "ls"])
const SEARCH_FIELDS: Record<string, string[]> = { grep: ["glob"], find: ["pattern"] }
const SHELL_TOOLS = new Set(["bash", "powershell"])

function isSensitiveAbsolute(resolved: string): boolean {
  const base = path.basename(resolved)
  if (base === ".env" || base.startsWith(".env.") || base === ".extra") return true
  return resolved
    .split(path.sep)
    .some((part) => part === ".aws" || part === ".ssh" || part === "secrets")
}

function canonicalPath(resolved: string): string {
  const missing: string[] = []
  let current = resolved
  while (true) {
    try {
      const real = fs.realpathSync(current)
      return missing.length > 0 ? path.join(real, ...missing.reverse()) : real
    } catch {
      const parent = path.dirname(current)
      if (parent === current) return resolved
      missing.push(path.basename(current))
      current = parent
    }
  }
}

function isSensitivePath(input: string, cwd: string): boolean {
  const resolved = path.resolve(cwd, input)
  if (isSensitiveAbsolute(resolved)) return true
  return isSensitiveAbsolute(canonicalPath(resolved))
}

function collectStrings(value: unknown, out: string[], depth = 0): void {
  if (depth > 4 || value === null || value === undefined) return
  if (typeof value === "string") {
    out.push(value)
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out, depth + 1)
  } else if (typeof value === "object") {
    for (const item of Object.values(value as Record<string, unknown>)) {
      collectStrings(item, out, depth + 1)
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
        const value = input[field]
        if (typeof value !== "string" || value.length === 0) continue
        if (SENSITIVE_TEXT.test(value) || isSensitivePath(value, cwd)) return blocked()
      }
      return
    }

    if (SHELL_TOOLS.has(event.toolName)) {
      const input = event.input as Record<string, unknown>
      if (typeof input.command === "string" && SENSITIVE_TEXT.test(input.command)) return blocked()
      return
    }

    const strings: string[] = []
    collectStrings(event.input, strings)
    if (strings.some((text) => SENSITIVE_TEXT.test(text) || isSensitivePath(text, cwd))) {
      return blocked()
    }
  })
}

import * as path from "node:path"
import type { ExtensionAPI, ToolCallEvent } from "@earendil-works/pi-coding-agent"

const SENSITIVE_TEXT =
  /(^|[\s"'/\\=])\.env(?:\.[^\s"'/\\=]+)?(?=$|[\s"'/\\=,;|&])|(^|[\s"'/\\=])\.extra(?=$|[\s"'/\\=,;|&])|(^|[\s"'/\\=])(?:\.aws|\.ssh)(?=$|[\s"'/\\=,;|&:])|(^|[\s"'/\\=])secrets[/\\]/

const FILE_TOOLS = new Set(["read", "edit", "write", "grep", "find", "ls"])
const SHELL_TOOLS = new Set(["bash", "powershell"])

function isSensitivePath(input: string, cwd: string): boolean {
  const resolved = path.resolve(cwd, input)
  const base = path.basename(resolved)
  if (base === ".env" || base.startsWith(".env.") || base === ".extra") return true
  const parts = resolved.split(path.sep).filter(Boolean)
  if (parts.some((part) => part === ".aws" || part === ".ssh")) return true
  const rel = path.relative(cwd, resolved)
  return (
    rel !== "" &&
    !rel.startsWith("..") &&
    !path.isAbsolute(rel) &&
    rel.split(path.sep).includes("secrets")
  )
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

function pathInput(event: ToolCallEvent): string | undefined {
  if (!FILE_TOOLS.has(event.toolName)) return undefined
  const input = event.input as Record<string, unknown>
  const value = input.path
  return typeof value === "string" && value.length > 0 ? value : undefined
}

export default function pathGuard(pi: ExtensionAPI) {
  pi.on("tool_call", (event, ctx) => {
    const cwd = ctx.cwd
    const blocked = () => ({
      block: true,
      reason: "Access to .env/.extra files, secrets/, .aws/, or .ssh/ is blocked.",
    })

    const filePath = pathInput(event)
    if (filePath && isSensitivePath(filePath, cwd)) return blocked()

    if (FILE_TOOLS.has(event.toolName)) {
      const input = event.input as Record<string, unknown>
      if (typeof input.path === "string" && SENSITIVE_TEXT.test(input.path)) return blocked()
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

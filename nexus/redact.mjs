const mask = '[REDACTED]';

// Never pass provider API keys to a child process.
export function childEnvironment() {
  return Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !/^(OPENAI_API_KEY|CODEX_API_KEY|GEMINI_API_KEY|GOOGLE_API_KEY)$/i.test(name)));
}

// Always apply to the complete text assembled so far, never to isolated deltas.
// A value or email address may cross several provider messages.
export function redact(value) {
  return String(value ?? '')
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\b(?:set-cookie|(?:session[_-]?)?cookie|authorization|proxy-authorization)["']?[ \t]*[:=][^\r\n]*/gi, mask)
    .replace(/\bBearer[ \t:=]+[^\s,;]*/gi, mask)
    .replace(/\b([a-z]{1,20}:\/\/)[^/\s@]+@/gi, '$1' + mask + '@')
    .replace(/\bsk-[\w.-]*/gi, mask)
    .replace(/\b(?:AIza|AQ\.)[\w.-]*/g, mask)
    .replace(/\b(?:gh[pousr]_|github_pat_|xox[baprs]-)[\w.-]*/gi, mask)
    .replace(/\beyJ[\w-]*\.[\w-]*\.?[\w-]*/g, mask)
    .replace(/\b(?:[\w-]{1,64}[_-])?(?:[\w]{0,64}token|api[ _-]?key|access[_-]?key[_-]?id|password|passwd|pwd|client[_-]?secret|secret|account[_-]?id)["']?[ \t]*(?:[:=]| is\b)[ \t]*(?:"[^"\r\n]*"?|'[^'\r\n]*'?|[^\s,;]*)/gi, mask)
    .replace(/--(?:[\w-]{1,64}[_-])?(?:token|api[_-]?key|password|passwd|secret)\s+(?:"[^"\r\n]*"?|'[^'\r\n]*'?|[^\s,;]*)/gi, mask)
    .replace(/\b(?:token|password|passwd|api[ _-]?key)[ \t]+(?!counts?\b|usage\b|limits?\b|budget\b|policy\b|reset\b)(?:"[^"\r\n]*"?|'[^'\r\n]*'?|[^\s,;]+)/gi, mask)
    .replace(/(^|[\s<>"'(),;=:])([^\s<>"'(),;=:@]+)@[^\s<>"'(),;]*/gu, '$1' + mask)
    .replace(/\b([A-Z]:[\\/]+Users[\\/]+|\/(?:home|Users)\/)[^\\/\s]+/gi, '$1' + mask);
}

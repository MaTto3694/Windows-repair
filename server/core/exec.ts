import { execFile, spawn, ChildProcess } from "child_process";
import type { Response } from "express";
import { loadSettings } from "./settings";

export interface CommandResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  cancelled?: boolean;
}

export interface StreamEvent {
  type: "start" | "stdout" | "stderr" | "status" | "done" | "error";
  data?: string;
  exitCode?: number;
  cancelled?: boolean;
  timestamp: string;
}

interface ActiveOperation {
  id: string;
  child: ChildProcess | null;
  events: StreamEvent[];
  listeners: Set<Response>;
  finished: boolean;
  cancelled: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
  createdAt: number;
}

const operations = new Map<string, ActiveOperation>();
const cancelledOperationIds = new Set<string>();

/**
 * Decodes Windows command output cleanly.
 * Crucially fixes sfc.exe emitting UTF-16LE (alternating null bytes) when stdout is piped!
 */
export function decodeWindowsBuffer(buf: Buffer): string {
  if (!buf || buf.length === 0) return "";

  // UTF-16LE BOM
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.slice(2).toString("utf16le").replace(/\u0000/g, "");
  }

  // Heuristic for BOM-less UTF-16LE (common with sfc.exe on Windows)
  const sampleLen = Math.min(buf.length, 512);
  let nullBytes = 0;
  let oddNulls = 0;
  for (let i = 0; i < sampleLen; i++) {
    if (buf[i] === 0) {
      nullBytes++;
      if (i % 2 === 1) oddNulls++;
    }
  }
  if (sampleLen >= 4 && nullBytes > sampleLen * 0.25 && oddNulls > nullBytes * 0.7) {
    const evenLen = buf.length - (buf.length % 2);
    return buf.slice(0, evenLen).toString("utf16le").replace(/\u0000/g, "");
  }

  return buf.toString("utf8").replace(/\u0000/g, "");
}

export function psQuote(value: string): string {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

export function decodePowerShellValue(encoded: string): string {
  const decoded = Buffer.from(encoded.trim(), "base64").toString("utf8");
  return decoded === "__EMPTY__" ? "" : decoded;
}

export function decodePowerShellValues(output: string, expectedCount: number): string[] {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < expectedCount) {
    throw new Error("PowerShell returned incomplete diagnostic data.");
  }
  return lines.slice(0, expectedCount).map(decodePowerShellValue);
}

export function decodePowerShellRows(output: string, columnCount: number): string[][] {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.includes("|"))
    .map((line) => line.split("|"))
    .filter((parts) => parts.length === columnCount)
    .map((parts) => parts.map(decodePowerShellValue));
}

export function runFileBuffer(
  exe: string,
  args: string[],
  options?: { timeout?: number; stdinData?: string; operationId?: string }
): Promise<CommandResult> {
  if (process.platform !== "win32") {
    return Promise.reject(new Error("This operation requires a Windows host."));
  }
  const opId = options && options.operationId;
  if (opId && cancelledOperationIds.has(opId)) {
    return Promise.reject(new Error("Operation cancelled by user."));
  }

  const defaultTimeout = loadSettings().commandTimeoutSec * 1000;
  const timeout = (options && options.timeout) || defaultTimeout;

  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { windowsHide: true });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let totalBytes = 0;
    const maxBytes = 12 * 1024 * 1024;
    let settled = false;

    const op = opId ? getOrCreateOperation(opId) : null;
    if (op) {
      op.child = child;
      emitOperationEvent(op, { type: "start", data: `${exe} ${args.join(" ")}`, timestamp: new Date().toISOString() });
    }

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      void terminateProcessTree(child);
      const stdout = decodeWindowsBuffer(Buffer.concat(stdoutChunks));
      const stderr = decodeWindowsBuffer(Buffer.concat(stderrChunks)) + "\nCommand timed out.";
      if (op) finishOperation(op, 124, stdout, stderr, false);
      reject(Object.assign(new Error("Command timed out."), { stdout, stderr, code: 124 }));
    }, timeout);

    if (options && typeof options.stdinData === "string" && child.stdin) {
      try {
        child.stdin.write(options.stdinData);
        child.stdin.end();
      } catch {
        // Ignore broken pipe if child exited early
      }
    } else if (child.stdin) {
      try {
        child.stdin.end();
      } catch {
        // Ignore
      }
    }

    if (child.stdout) {
      child.stdout.on("data", (chunk: Buffer) => {
        if (totalBytes < maxBytes) {
          stdoutChunks.push(chunk);
          totalBytes += chunk.length;
        }
        if (op) {
          const text = decodeWindowsBuffer(chunk);
          if (text) emitOperationEvent(op, { type: "stdout", data: text, timestamp: new Date().toISOString() });
        }
      });
    }

    if (child.stderr) {
      child.stderr.on("data", (chunk: Buffer) => {
        if (totalBytes < maxBytes) {
          stderrChunks.push(chunk);
          totalBytes += chunk.length;
        }
        if (op) {
          const text = decodeWindowsBuffer(chunk);
          if (text) emitOperationEvent(op, { type: "stderr", data: text, timestamp: new Date().toISOString() });
        }
      });
    }

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const stdout = decodeWindowsBuffer(Buffer.concat(stdoutChunks));
      const stderr = decodeWindowsBuffer(Buffer.concat(stderrChunks)) || err.message;
      if (op) finishOperation(op, 1, stdout, stderr, op.cancelled);
      reject(Object.assign(err, { stdout, stderr, code: 1 }));
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const exitCode = typeof code === "number" ? code : 1;
      const stdout = decodeWindowsBuffer(Buffer.concat(stdoutChunks));
      const stderr = decodeWindowsBuffer(Buffer.concat(stderrChunks));
      const cancelled = Boolean((opId && cancelledOperationIds.has(opId)) || (op && op.cancelled));
      if (op) {
        op.child = null;
        finishOperation(op, exitCode, stdout, stderr, cancelled);
      }
      resolve({ stdout, stderr, exitCode, cancelled });
    });
  });
}

export async function runFile(
  exe: string,
  args: string[],
  timeout = 600000,
  stdinData?: string
): Promise<{ stdout: string; stderr: string }> {
  const result = await runFileBuffer(exe, args, { timeout, stdinData });
  if (result.exitCode !== 0) {
    const err = new Error(result.stderr.trim() || result.stdout.trim() || `${exe} exited with code ${result.exitCode}`) as Error & {
      stdout: string;
      stderr: string;
      code: number;
    };
    err.stdout = result.stdout;
    err.stderr = result.stderr;
    err.code = result.exitCode;
    throw err;
  }
  return { stdout: result.stdout, stderr: result.stderr };
}

export async function runPowerShell(script: string, timeout = 60000): Promise<{ stdout: string; stderr: string }> {
  // Force UTF-8 output encoding inside PowerShell so Arabic/Unicode paths and names never corrupt.
  const wrapped = "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;\n" + script;
  const encodedCommand = Buffer.from(wrapped, "utf16le").toString("base64");
  return runFile(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encodedCommand],
    timeout
  );
}

function getOrCreateOperation(id: string): ActiveOperation {
  let op = operations.get(id);
  if (!op) {
    // Cleanup old finished operations to prevent unbounded memory growth
    if (operations.size > 64) {
      const now = Date.now();
      for (const [key, item] of operations.entries()) {
        if (item.finished && now - item.createdAt > 10 * 60 * 1000) {
          operations.delete(key);
        }
      }
    }
    op = {
      id,
      child: null,
      events: [],
      listeners: new Set(),
      finished: false,
      cancelled: cancelledOperationIds.has(id),
      stdout: "",
      stderr: "",
      exitCode: 0,
      createdAt: Date.now(),
    };
    operations.set(id, op);
  }
  return op;
}

function emitOperationEvent(op: ActiveOperation, event: StreamEvent): void {
  op.events.push(event);
  if (op.events.length > 2000) {
    op.events = op.events.slice(-1500);
  }
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const res of op.listeners) {
    try {
      res.write(payload);
    } catch {
      op.listeners.delete(res);
    }
  }
}

function finishOperation(
  op: ActiveOperation,
  exitCode: number,
  stdout: string,
  stderr: string,
  cancelled: boolean
): void {
  op.stdout = stdout;
  op.stderr = stderr;
  op.exitCode = exitCode;
  op.cancelled = cancelled;
  op.finished = true;
  emitOperationEvent(op, {
    type: "done",
    exitCode,
    cancelled,
    timestamp: new Date().toISOString(),
  });
  for (const res of op.listeners) {
    try {
      res.end();
    } catch {
      // Ignore
    }
  }
  op.listeners.clear();
}

export function attachOperationStream(operationId: string, res: Response): void {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const op = getOrCreateOperation(operationId);
  for (const evt of op.events) {
    res.write(`data: ${JSON.stringify(evt)}\n\n`);
  }
  if (op.finished) {
    res.end();
    return;
  }
  op.listeners.add(res);
  res.on("close", () => {
    op.listeners.delete(res);
  });
}

export function isOperationCancelled(operationId: string): boolean {
  return cancelledOperationIds.has(operationId);
}

export function terminateProcessTree(child: ChildProcess | null): Promise<boolean> {
  if (!child || !child.pid) return Promise.resolve(false);
  if (process.platform === "win32") {
    return new Promise((resolve) => {
      execFile("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, timeout: 10000 }, (err) => {
        if (err) {
          try {
            resolve(child.kill());
          } catch {
            resolve(false);
          }
        } else {
          resolve(true);
        }
      });
    });
  }
  try {
    return Promise.resolve(child.kill("SIGTERM"));
  } catch {
    return Promise.resolve(false);
  }
}

export async function cancelOperation(operationId: string): Promise<{ stopped: boolean; message: string }> {
  cancelledOperationIds.add(operationId);
  if (cancelledOperationIds.size > 512) {
    const oldest = cancelledOperationIds.values().next().value;
    if (oldest) cancelledOperationIds.delete(oldest);
  }
  const op = operations.get(operationId);
  if (!op || !op.child || !op.child.pid) {
    return {
      stopped: false,
      message: "Cancellation recorded. No further commands for this operation will start.",
    };
  }
  op.cancelled = true;
  const killed = await terminateProcessTree(op.child);
  return {
    stopped: killed,
    message: killed
      ? "The active Windows command was terminated."
      : "Stop signal sent; no further steps will start.",
  };
}

import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { win32 } from 'node:path';
import { promisify } from 'node:util';
import { childEnvironment, redact } from './redact.mjs';

// Neither executable paths nor PowerShell source come from the request.
function systemDirectory() {
  const root = process.env.SystemRoot;
  if (process.platform !== 'win32' || !/^[A-Z]:\\Windows$/i.test(root)) {
    throw new Error('The Windows system directory is unavailable.');
  }
  return win32.join(root, 'System32');
}

const checkHealth = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
try {
  $processors = @(Get-CimInstance Win32_Processor)
  # Measure-Object would count a missing sample as zero. If any CPU has no
  # sample, read the formatted aggregate counter for the entire host instead.
  if ($processors.Count -eq 0 -or $processors.Where({ $null -eq $_.LoadPercentage }).Count) {
    $counter = Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'"
    $load = $counter.PercentProcessorTime
    if ($null -eq $load) { throw 'CPU load is unavailable.' }
  } else {
    $load = ($processors | Measure-Object LoadPercentage -Average).Average
  }
  $os = Get-CimInstance Win32_OperatingSystem
  @{
    cpuPercent = $load
    totalKiB = $os.TotalVisibleMemorySize
    freeKiB = $os.FreePhysicalMemory
    timestamp = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
  } | ConvertTo-Json -Compress
} catch {
  @{ error = $_.Exception.Message } | ConvertTo-Json -Compress
}`;

async function inspect(signal) {
  const cwd = systemDirectory();
  const shell = win32.join(cwd, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  let stdout;
  try {
    ({ stdout } = await promisify(execFile)(shell,
      ['-NoProfile', '-NonInteractive', '-Command', checkHealth],
      { cwd, env: childEnvironment(), windowsHide: true, signal, timeout: 15_000, maxBuffer: 16384 }));
  } catch (error) {
    // execFile's raw message can include the entire script and stderr.
    throw new Error('PowerShell health check failed: ' + (error.killed ? 'timed out' : error.code));
  }
  let result;
  try {
    result = JSON.parse(stdout);
  } catch {
    throw new Error('PowerShell returned an invalid health report.');
  }
  if (result?.error) throw new Error('CIM: ' + result.error);
  return result;
}

function launch() {
  const cwd = systemDirectory();
  return new Promise((resolve, reject) => {
    const child = spawn(win32.join(cwd, 'taskmgr.exe'), [], {
      cwd, env: childEnvironment(), detached: true, stdio: 'ignore', windowsHide: false,
    });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

const windowsRunners = Object.freeze({ inspect, launch });

export const fakeRunners = Object.freeze({
  inspect: () => ({
    cpuPercent: 18, totalKiB: 16777216, freeKiB: 6291456, timestamp: new Date().toISOString(),
  }),
  launch: () => {},
});

function describeHealth({ cpuPercent, totalKiB, freeKiB, timestamp } = {}) {
  if (!Number.isFinite(cpuPercent) || cpuPercent < 0 || cpuPercent > 100 ||
      !Number.isSafeInteger(totalKiB) || !Number.isSafeInteger(freeKiB) ||
      totalKiB <= 0 || freeKiB < 0 || freeKiB > totalKiB ||
      typeof timestamp !== 'string' || !Number.isFinite(Date.parse(timestamp))) {
    throw new Error('Missing or invalid CPU, memory or timestamp data from CIM.');
  }
  const gib = kib => (kib / 1048576).toFixed(2) + ' GiB';
  return [
    'CPU load: ' + cpuPercent.toFixed(1) + '%',
    'RAM used: ' + gib(totalKiB - freeKiB),
    'RAM free: ' + gib(freeKiB),
    'RAM total: ' + gib(totalKiB),
    'Sampled: ' + new Date(timestamp).toISOString(),
  ].join('\n');
}

// The chat owns one current turn. Approval and Stop apply only to that instance.
export function createToolTurn(name, publish, runners = windowsRunners) {
  if (name !== 'inspect_system_health' && name !== 'open_task_manager') {
    throw new Error('Unknown Windows tool.');
  }
  const requiresApproval = name === 'open_task_manager';
  const simulated = runners === fakeRunners ? 'Simulated · ' : '';
  const turnId = randomUUID();
  const timestamp = new Date().toISOString();
  const started = performance.now();
  const controller = new AbortController();
  let status = 'Running';
  let approval = null;
  let duration = null;
  let tools = '';
  let error = '';
  let launched = false;
  let stopRequested = false;

  function finish(outcome, output, failure = '') {
    if (duration !== null) return;
    duration = Math.floor(performance.now() - started);
    approval = null;
    status = outcome;
    tools = output ? simulated + redact(output) : '';
    error = redact(failure);
    publish();
  }

  const irreversible = 'Already launched — cannot recall';
  async function run() {
    status = 'Executing tools';
    publish();
    try {
      if (requiresApproval) {
        await runners.launch();
        launched = true;
        finish('Completed', stopRequested ? irreversible : 'Task Manager launch started.');
      } else {
        const sample = await runners.inspect(controller.signal);
        finish('Completed', describeHealth(sample));
      }
    } catch (cause) {
      finish('Failed', '', cause?.message || 'The Windows tool failed.');
    }
  }

  return {
    turnId,
    tool: name,
    get active() { return duration === null; },
    snapshot() {
      return {
        turnId, provider: 'Local Windows Tool', tool: name, launched, timestamp,
        task: requiresApproval ? 'Open Task Manager' : 'Check CPU & RAM',
        status, assistant: '', tools, error, approval: approval && { ...approval },
        elapsedMs: duration ?? Math.floor(performance.now() - started),
      };
    },
    start() {
      if (status !== 'Running') throw new Error('Tool already started.');
      if (!requiresApproval) return void run();
      status = 'Awaiting approval';
      approval = {
        id: randomUUID(),
        summary: simulated + name + '\nOpen Windows Task Manager (taskmgr.exe) once, with no arguments. You can close it manually.',
      };
      publish();
    },
    answer(data) {
      if (!approval || data.turnId !== turnId || data.approvalId !== approval.id ||
          typeof data.approve !== 'boolean') {
        throw new Error('No matching pending approval.');
      }
      approval = null; // Consume the capability synchronously, before dispatch.
      if (!data.approve) return finish('Denied', 'Denied. Task Manager was not opened.');
      void run();
    },
    stop(id) {
      if (id !== turnId) throw new Error('No matching tool turn.');
      if (launched) {
        tools = simulated + irreversible;
        publish();
      } else if (duration !== null) {
        throw new Error('Tool already finished.');
      } else if (requiresApproval && status === 'Executing tools') {
        // Dispatch has started. Wait for the OS to report spawn or failure.
        stopRequested = true;
        tools = simulated + 'Launch requested. Waiting for confirmation.';
        publish();
      } else {
        controller.abort();
        finish('Cancelled', requiresApproval ? 'Cancelled before launch.' : 'Health check cancelled.');
      }
    },
  };
}

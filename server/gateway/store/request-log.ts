import type { RequestLogEntry } from "../../../shared/types/gateway.ts";

const MAX_LOGS_PER_USER = 100;
const logs: RequestLogEntry[] = [];

export function addRequestLog(entry: RequestLogEntry): void {
  logs.unshift(entry);
  if (entry.userId) {
    let count = 0;
    for (let i = logs.length - 1; i >= 0; i -= 1) {
      if (logs[i].userId === entry.userId) {
        count += 1;
        if (count > MAX_LOGS_PER_USER) {
          logs.splice(i, 1);
        }
      }
    }
  } else if (logs.length > MAX_LOGS_PER_USER) {
    logs.length = MAX_LOGS_PER_USER;
  }
}

export function getRequestLogs(userId?: string): RequestLogEntry[] {
  if (!userId) return [];
  return logs.filter((entry) => entry.userId === userId);
}

export function clearRequestLogs(userId: string): void {
  for (let i = logs.length - 1; i >= 0; i -= 1) {
    if (logs[i].userId === userId) {
      logs.splice(i, 1);
    }
  }
}

export function getLogSummary(userId?: string) {
  const userLogs = userId ? logs.filter((l) => l.userId === userId) : [];
  const totalRequests = userLogs.length;
  let successCount = 0;
  let fallbackCount = 0;
  let errorCount = 0;
  let latencySum = 0;

  for (const entry of userLogs) {
    latencySum += entry.durationMs;
    if (entry.outcome === "success") successCount += 1;
    else if (entry.outcome === "fallback") fallbackCount += 1;
    else errorCount += 1;
  }

  return {
    totalRequests,
    successCount,
    fallbackCount,
    errorCount,
    avgLatencyMs: totalRequests > 0 ? Math.round(latencySum / totalRequests) : 0,
  };
}

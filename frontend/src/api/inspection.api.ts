import { apiUrl, request } from "./client";
import type {
  AiPhotoTestResult,
  AppData,
  Area,
  HistoryEntry,
  QrLinkItem,
  Session,
  Status,
  Table,
  ViolationItem,
} from "../types";

interface SessionSummaryResponse {
  session_id: string;
  inspection_date: string;
  status: string;
  expected_table_count: number;
  submitted_count: number;
  completed_count: number;
  last_updated_at: string | null;
}

interface SessionListResponse {
  items: SessionSummaryResponse[];
  next_cursor: string | null;
}

interface BackendTableRow {
  table_id: string;
  zone_id: string;
  table_number: number;
  status: string;
  source: string | null;
  confidence: number | null;
  image_url: string | null;
  has_person?: boolean;
  submission_id: string | null;
  submitted_at: string | null;
  result_version: number;
}

interface TableListResponse {
  items: BackendTableRow[];
  next_cursor: string | null;
}

interface TableHistoryResponse {
  items: Array<{
    version: number;
    source: string;
    status: string;
    reason: string | null;
    confidence: number | null;
    error_code: string | null;
    updated_by: string | null;
    created_at: string;
  }>;
}

interface TableDetailResponse {
  table_id: string;
  zone_id: string;
  image: {
    submission_id: string;
    url: string | null;
    size: number | null;
    mime_type: string | null;
    submitter: string | null;
    submitted_at: string | null;
  } | null;
  ai_result: {
    status: string;
    image_quality?: string | null;
    has_person?: boolean;
    violations?: ViolationItem[];
    reason: string | null;
    confidence: number | null;
  } | null;
  final_result: {
    status: string;
    source: string | null;
    reason: string | null;
    result_version: number;
  };
}

interface JobResponse {
  job_id: string;
  status: string;
  progress: { completed: number; total: number; percentage: number };
  failed_items: Array<{ code: string; message: string; table_id?: string }>;
}

function toStatus(value: string): Status {
  const normalized = value.toUpperCase();
  if (["PASS", "FAIL", "REVIEW", "ERROR", "PENDING"].includes(normalized)) {
    return normalized as Status;
  }
  return "PENDING";
}

function toArea(value: string): Area {
  const normalized = value.toUpperCase();
  return ["A", "B", "C", "D"].includes(normalized) ? (normalized as Area) : "A";
}

function historyText(item: TableHistoryResponse["items"][number]): string {
  if (item.reason) return item.reason;
  if (item.updated_by) return `${item.updated_by} 판정`;
  return `${item.source} 판정`;
}

function historyTime(value: string): string {
  return value.includes("T") ? value.slice(11, 16) : value;
}

async function getTableData(sessionId: string, row: BackendTableRow): Promise<Table> {
  const [detail, history] = await Promise.all([
    request<TableDetailResponse>(`/sessions/${sessionId}/tables/${row.table_id}`).catch(() => null),
    request<TableHistoryResponse>(`/sessions/${sessionId}/tables/${row.table_id}/history`).catch(
      () => null,
    ),
  ]);
  const finalResult = detail?.final_result;
  const aiResult = detail?.ai_result;
  const source = finalResult ? finalResult.source : row.source;
  const resultVersion = finalResult?.result_version;
  const entries = history?.items ?? [];
  const historyVersion = entries[entries.length - 1]?.version ?? 0;

  const mappedHistory: HistoryEntry[] = entries.map((item) => ({
    text: historyText(item),
    time: historyTime(item.created_at),
  }));

  return {
    id: row.table_id,
    area: toArea(row.zone_id),
    status: toStatus(finalResult?.status ?? row.status),
    reason: finalResult?.reason ?? aiResult?.reason ?? "",
    confidence: detail ? (aiResult?.confidence ?? null) : row.confidence,
    revised: source === "MANUAL" || source === "RESET",
    history: mappedHistory,
    violations: aiResult?.violations ?? [],
    imageQuality: aiResult?.image_quality ?? null,
    source,
    imageUrl: apiUrl((detail ? detail.image?.url : row.image_url) ?? ""),
    hasPerson: (detail ? aiResult?.has_person : row.has_person) ?? false,
    submissionId: (detail ? detail.image?.submission_id : row.submission_id) ?? null,
    submittedAt: (detail ? detail.image?.submitted_at : row.submitted_at) ?? null,
    resultVersion: history && historyVersion >= (resultVersion ?? 0) ? resultVersion : undefined,
  };
}

function matchesTableRow(table: Table, row: BackendTableRow): boolean {
  return (
    table.resultVersion === row.result_version &&
    table.submissionId === row.submission_id &&
    table.status === toStatus(row.status) &&
    table.source === row.source &&
    table.area === toArea(row.zone_id) &&
    table.imageUrl === apiUrl(row.image_url ?? "")
  );
}

async function getSessionData(
  summary: SessionSummaryResponse,
  previous?: Session,
): Promise<Session> {
  const tables = await request<TableListResponse>(`/sessions/${summary.session_id}/tables`);
  const previousTables = new Map(previous?.tables.map((table) => [table.id, table]));
  const mappedTables = await Promise.all(
    tables.items.map((row) => {
      const existing = previousTables.get(row.table_id);
      return existing && matchesTableRow(existing, row)
        ? existing
        : getTableData(summary.session_id, row);
    }),
  );

  return {
    id: summary.session_id,
    date: summary.inspection_date,
    closed: summary.status === "CLOSED",
    tables: mappedTables,
  };
}

export async function fetchInspectionData(previous: AppData): Promise<AppData> {
  const response = await request<SessionListResponse>("/sessions");
  const previousSessions = new Map(previous.sessions.map((session) => [session.id, session]));
  return {
    sessions: await Promise.all(
      response.items.map((summary) =>
        getSessionData(summary, previousSessions.get(summary.session_id)),
      ),
    ),
  };
}

export function createApiSession(inspectionDate: string) {
  return request<SessionSummaryResponse>("/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      inspection_date: inspectionDate,
      started_at: new Date().toISOString(),
      expected_table_count: 16,
      zone_count: 4,
    }),
  });
}

export function closeApiSession(sessionId: string) {
  return request<SessionSummaryResponse>(`/sessions/${sessionId}/close`, { method: "POST" });
}

export function setManualResult(
  sessionId: string,
  tableId: string,
  status: "PASS" | "FAIL" | "REVIEW",
  reason: string,
) {
  return request(`/sessions/${sessionId}/tables/${tableId}/result`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status, reason: reason || "관리자가 수동으로 판정을 수정했습니다." }),
  });
}

export function reprocessApiTable(sessionId: string, tableId: string, reason: string) {
  return request<{ job_id: string; table_id: string; status: string }>(
    `/sessions/${sessionId}/tables/${tableId}/reprocess`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: reason || "관리자가 재판독을 요청했습니다.", force: true }),
    },
  );
}

export function getApiJob(jobId: string, waitSeconds = 0) {
  const query = waitSeconds > 0 ? `?wait=${waitSeconds}` : "";
  return request<JobResponse>(`/jobs/${jobId}${query}`);
}

export async function waitForApiJob(jobId: string): Promise<JobResponse> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const job = await getApiJob(jobId, 25);
    if (["SUCCEEDED", "FAILED", "PARTIAL_FAILED"].includes(job.status)) return job;
  }
  throw new Error("판독 작업이 오래 걸리고 있습니다. 잠시 후 새로고침해 주세요.");
}

export function fetchSessionQrLinks(sessionId: string) {
  return request<{ session_id: string; configured: boolean; items: QrLinkItem[] }>(
    `/sessions/${sessionId}/qr-links`,
  );
}

export async function testPhotoDetection(file: File, tableId = "DEMO-01"): Promise<AiPhotoTestResult> {
  const form = new FormData();
  form.append("file", file);
  form.append("table_id", tableId);
  const res = await fetch(apiUrl("/api/v1/ai/test-photo"), {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    let detail = `요청 실패 (${res.status})`;
    try {
      const payload = (await res.json()) as { detail?: string };
      if (payload.detail) detail = payload.detail;
    } catch {
      // ignore json parse error
    }
    throw new Error(detail);
  }
  return (await res.json()) as AiPhotoTestResult;
}

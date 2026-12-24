import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  closeApiSession,
  createApiSession,
  fetchInspectionData,
  reprocessApiTable,
  setManualResult,
  waitForApiJob,
} from "../api/inspection.api";
import { counts } from "../utils/inspectionStats";
import { STATUS_INFO } from "../constants/inspection";
import { readInspectionLocation, writeInspectionLocation } from "../router/location";
import type { InspectionLocation } from "../router/location";
import type { AppData, AreaFilter, Filter, InspectionAction, Table, View } from "../types";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "API 요청에 실패했습니다.";
}

const RESULT_REFRESH_INTERVAL_MS = 5_000;

export function useInspection() {
  const [data, setData] = useState<AppData>({ sessions: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [location, setLocation] = useState(readInspectionLocation);
  const { view, area: selectedArea, sessionId, tableId: selectedId, detailOpen } = location;
  const [filter, setFilter] = useState<Filter>("전체");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [creatingSession, setCreatingSession] = useState(false);
  const latestData = useRef(data);
  const requestSequence = useRef(0);
  const appliedSequence = useRef(0);
  const session = data.sessions.find((item) => item.id === sessionId) ?? data.sessions[0];

  const refreshFromApi = useCallback(async () => {
    const requestId = ++requestSequence.current;
    const next = await fetchInspectionData(latestData.current);
    if (requestId < appliedSequence.current) return;
    appliedSequence.current = requestId;
    latestData.current = next;
    setData(next);
  }, []);

  const loadInspection = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      await refreshFromApi();
    } catch (error) {
      setLoadError(`점검 데이터를 불러오지 못했습니다. ${errorMessage(error)}`);
    } finally {
      setLoading(false);
    }
  }, [refreshFromApi]);

  useEffect(() => {
    void loadInspection();
  }, [loadInspection]);

  useEffect(() => {
    if (loading || loadError) return;
    let cancelled = false;
    let timeoutId = window.setTimeout(refreshResults, RESULT_REFRESH_INTERVAL_MS);

    async function refreshResults() {
      await refreshFromApi().catch(() => undefined);
      if (!cancelled) timeoutId = window.setTimeout(refreshResults, RESULT_REFRESH_INTERVAL_MS);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [loading, loadError, refreshFromApi]);

  useEffect(() => {
    function restoreLocation() {
      setLocation(readInspectionLocation());
      setFilter("전체");
      setSearch("");
      setMessage("");
      setReason("");
    }

    window.addEventListener("popstate", restoreLocation);
    return () => window.removeEventListener("popstate", restoreLocation);
  }, []);

  const sessionIndex = data.sessions.findIndex((item) => item.id === session?.id);
  const sessionLabel = `${sessionIndex + 1}회차`;
  const tables = session?.tables ?? [];
  const c = counts(tables);
  const queue = tables.filter((table) => table.status === "REVIEW" || table.status === "ERROR");
  const reviewTable = queue.find((table) => table.id === selectedId) ?? queue[0];
  const areaTables =
    selectedArea === "전체" ? tables : tables.filter((table) => table.area === selectedArea);
  const selected = areaTables.find((table) => table.id === selectedId) ?? areaTables[0];
  const visible = areaTables.filter(
    (table) =>
      (filter === "전체" || (filter === "수정됨" ? table.revised : table.status === filter)) &&
      table.id.toLowerCase().includes(search.toLowerCase()),
  );

  async function updateSelected(table: Table, kind: InspectionAction) {
    if (!session || session.closed) return;
    if (table.status === "PENDING") return;

    try {
      if (kind === "PASS" || kind === "FAIL") {
        await setManualResult(session.id, table.id, kind, reason);
        await refreshFromApi();
        setMessage(`${table.id} 판정을 ${STATUS_INFO[kind][0]}(으)로 수정했습니다.`);
      } else {
        const job = await reprocessApiTable(session.id, table.id, reason);
        setMessage(`${table.id} 판독 작업을 시작했습니다.`);
        const result = await waitForApiJob(job.job_id);
        await refreshFromApi();
        setMessage(
          result.status === "SUCCEEDED"
            ? `${table.id} 판독이 완료되었습니다.`
            : `${table.id} 판독이 완료되지 않았습니다. 결과를 확인해 주세요.`,
        );
      }
      setReason("");
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  function updateLocation(changes: Partial<InspectionLocation>, addHistoryEntry = false) {
    const next = {
      ...location,
      sessionId: session?.id ?? location.sessionId,
      ...changes,
    };
    writeInspectionLocation(next, addHistoryEntry);
    setLocation(next);
  }

  function resetControls() {
    setFilter("전체");
    setSearch("");
    setMessage("");
    setReason("");
  }

  function changeSession(id: string) {
    updateLocation({ sessionId: id, tableId: "", area: "전체" }, true);
    resetControls();
  }

  async function createSession(event: FormEvent) {
    event.preventDefault();
    if (creatingSession) return;

    setCreatingSession(true);
    try {
      const created = await createApiSession(new Date().toISOString().slice(0, 10));
      setDialogOpen(false);
      await refreshFromApi();
      updateLocation(
        {
          view: "dashboard",
          sessionId: created.session_id,
          tableId: "",
          area: "전체",
          detailOpen: false,
        },
        true,
      );
      resetControls();
      setMessage("새 검사 회차를 만들었습니다.");
    } catch (error) {
      setDialogOpen(false);
      setMessage(errorMessage(error));
    } finally {
      setCreatingSession(false);
    }
  }

  async function closeSession() {
    if (!session || session.closed) return;
    if (tables.some((table) => table.status === "PENDING")) {
      setMessage("판독이 완료되지 않은 테이블이 있어 회차를 종료할 수 없습니다.");
      return;
    }

    try {
      await closeApiSession(session.id);
      await refreshFromApi();
      setMessage("검사 회차를 종료했습니다.");
    } catch (error) {
      setMessage(errorMessage(error));
    }
  }

  function selectArea(area: AreaFilter) {
    updateLocation({ area, tableId: "" });
    setReason("");
  }

  function navigate(next: View, area: AreaFilter = "전체") {
    updateLocation({ view: next, area, tableId: "", detailOpen: next === "manage" }, true);
    resetControls();
  }

  function selectTable(id: string) {
    updateLocation({ tableId: id, detailOpen: view === "manage" });
    setReason("");
  }

  function setDetailOpen(open: boolean) {
    updateLocation({ detailOpen: open });
  }

  return {
    data,
    loading,
    loadError,
    loadInspection,
    view,
    selectedArea,
    selectArea,
    filter,
    setFilter,
    search,
    setSearch,
    detailOpen,
    setDetailOpen,
    message,
    setMessage,
    reason,
    setReason,
    dialogOpen,
    setDialogOpen,
    creatingSession,
    session,
    sessionLabel,
    tables,
    areaTables,
    c,
    queue,
    selected,
    reviewTable,
    visible,
    updateSelected,
    changeSession,
    createSession,
    closeSession,
    navigate,
    selectTable,
  };
}

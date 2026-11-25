import { AREAS } from "../constants/inspection";
import type { AreaFilter, View } from "../types";

export interface InspectionLocation {
  view: View;
  area: AreaFilter;
  sessionId: string;
  tableId: string;
  detailOpen: boolean;
}

export function readInspectionLocation(): InspectionLocation {
  const params = new URLSearchParams(window.location.search);
  const page = params.get("view");
  const view = page === "manage" || page === "review" ? page : "dashboard";

  return {
    view,
    area: AREAS.find((area) => area === params.get("area")) ?? "전체",
    sessionId: params.get("session") ?? "",
    tableId: params.get("table") ?? "",
    detailOpen: view === "manage" && params.get("detail") !== "closed",
  };
}

export function writeInspectionLocation(location: InspectionLocation, addHistoryEntry: boolean) {
  const url = new URL(window.location.href);
  const params: Record<string, string> = {
    view: location.view === "dashboard" ? "" : location.view,
    area: location.view === "manage" && location.area !== "전체" ? location.area : "",
    session: location.sessionId,
    table: location.view === "dashboard" ? "" : location.tableId,
    detail: location.view === "manage" && !location.detailOpen ? "closed" : "",
  };

  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }

  if (url.href === window.location.href) return;
  if (addHistoryEntry) window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}

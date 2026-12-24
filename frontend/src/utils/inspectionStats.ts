import type { Status, Table } from "../types";

export function counts(tables: readonly Table[]): Record<Status, number> {
  const result: Record<Status, number> = {
    PASS: 0,
    FAIL: 0,
    REVIEW: 0,
    ERROR: 0,
    PENDING: 0,
  };
  for (const table of tables) result[table.status]++;
  return result;
}

export function areaStatus(tables: readonly Table[]): Status {
  if (tables.some((table) => table.status === "FAIL")) return "FAIL";
  if (tables.some((table) => table.status === "REVIEW" || table.status === "ERROR"))
    return "REVIEW";
  if (tables.length > 0 && tables.every((table) => table.status === "PASS")) return "PASS";
  return "PENDING";
}

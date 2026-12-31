export type Area = "A" | "B" | "C" | "D";
export type Status = "PASS" | "FAIL" | "REVIEW" | "ERROR" | "PENDING";
export type View = "dashboard" | "manage" | "review";
export type Filter = "전체" | "수정됨" | Status;
export type InspectionAction = "PASS" | "FAIL" | "reprocess";
export type AreaFilter = Area | "전체";

export interface HistoryEntry {
  text: string;
  time: string;
}

export interface ViolationItem {
  type: string;
  label: string;
  count: number;
  item_name?: string;
  location?: string;
}

export interface QrLinkItem {
  table_id: string;
  zone_id: string;
  table_number: string;
  prefill_url: string;
}

export interface AiPhotoTestResult {
  table_id: string;
  detected_table_id: string | null;
  has_person?: boolean;
  status: Status;
  image_quality: string;
  confidence: number;
  reason: string;
  model: string;
  violations: ViolationItem[];
}

export interface Table {
  id: string;
  area: Area;
  status: Status;
  reason: string;
  confidence: number | null;
  revised: boolean;
  history: HistoryEntry[];
  violations?: ViolationItem[];
  imageQuality?: string | null;
  source?: string | null;
  imageUrl?: string | null;
  hasPerson?: boolean;
  submissionId?: string | null;
  submittedAt?: string | null;
  resultVersion?: number;
}

export interface Session {
  id: string;
  date: string;
  closed: boolean;
  tables: Table[];
}

export interface AppData {
  sessions: Session[];
}

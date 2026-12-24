import { RefreshCw, X } from "lucide-react";
import type { InspectionAction, Table } from "../../types";
import * as styles from "../../styles";
import { Badge, Photo } from "./InspectionVisuals";
import { formatDate } from "../../utils/formatDate";

export interface InspectionActionsProps {
  table: Table;
  closed: boolean;
  reason: string;
  onReasonChange: (reason: string) => void;
  onUpdate: (table: Table, action: InspectionAction) => void;
}

export function InspectionActions({
  table,
  closed,
  reason,
  onReasonChange,
  onUpdate,
}: InspectionActionsProps) {
  if (closed) return <p css={styles.actionHint}>종료된 회차는 수정할 수 없습니다.</p>;

  if (table.status === "PENDING") {
    return (
      <>
        <div css={styles.actionTitle}>AI 판독</div>
        <p css={styles.actionHint}>
          {table.imageUrl
            ? "제출 사진을 자동으로 판독 중입니다."
            : "Google 폼에 사진을 제출하면 자동으로 판독합니다."}
        </p>
      </>
    );
  }

  return (
    <>
      <div css={styles.actionTitle}>관리자 조치</div>
      <div css={styles.actionButtonGroup}>
        <button css={styles.secondaryButton} onClick={() => onUpdate(table, "PASS")}>
          정상으로 수정
        </button>
        <button css={styles.primaryButton} onClick={() => onUpdate(table, "FAIL")}>
          이상 확정
        </button>
      </div>
      <button
        css={styles.fullSecondaryButton}
        disabled={!table.imageUrl}
        onClick={() => onUpdate(table, "reprocess")}
      >
        <RefreshCw aria-hidden="true" size={14} css={styles.iconMargin} /> 재판독 요청
      </button>
      <label css={styles.visuallyHidden} htmlFor="reason">
        수정 사유
      </label>
      <input
        id="reason"
        css={styles.textInput}
        placeholder="수정 사유 입력 (선택)"
        value={reason}
        onChange={(event) => onReasonChange(event.target.value)}
      />
    </>
  );
}

interface InspectionDetailProps extends InspectionActionsProps {
  sessionDate: string;
  onClose: () => void;
}

export function InspectionDetail({
  table,
  closed,
  reason,
  onReasonChange,
  onUpdate,
  sessionDate,
  onClose,
}: InspectionDetailProps) {
  return (
    <aside css={styles.detailPanel}>
      <div css={styles.detailHeader}>
        <div>
          <h2>{table.id}</h2>
          <p>
            {table.area} 구역 · {formatDate(sessionDate)}
          </p>
        </div>
        <button css={styles.closeButton} onClick={onClose} aria-label="상세 닫기">
          <X aria-hidden="true" size={20} />
        </button>
      </div>
      <Photo table={table} large />
      <div css={styles.detailSection}>
        <div css={styles.resultHeader}>
          AI 판독
          <Badge
            status={table.status}
            label={table.status === "PENDING" && table.imageUrl ? "판독 대기" : undefined}
          />
        </div>
        <div css={styles.resultReason}>{table.reason || "판독 결과가 없습니다."}</div>
        {table.violations && table.violations.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
            {table.violations.map((v, idx) => (
              <span
                key={`${v.type}-${idx}`}
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: "4px 9px",
                  borderRadius: 999,
                  background: "rgba(220, 38, 38, 0.09)",
                  color: "#b91c1c",
                  border: "1px solid rgba(220, 38, 38, 0.18)",
                }}
              >
                {v.label}
                {v.item_name ? `(${v.item_name})` : ""} ×{v.count}
                {v.location ? ` · ${v.location}` : ""}
              </span>
            ))}
          </div>
        )}
        {table.imageQuality && (
          <div style={{ fontSize: 12, color: "#64748b", marginTop: 8 }}>
            사진 화질: <b>{table.imageQuality}</b>
          </div>
        )}
        {table.confidence != null && (
          <>
            <div css={styles.confidenceMeta}>
              <span>판독 신뢰도</span>
              <b>{Math.round(table.confidence * 100)}%</b>
            </div>
            <div css={styles.progressTrack} data-role="progress-track">
              <i style={{ width: `${table.confidence * 100}%` }} />
            </div>
          </>
        )}
      </div>
      <div css={styles.detailSection}>
        <InspectionActions
          table={table}
          closed={closed}
          reason={reason}
          onReasonChange={onReasonChange}
          onUpdate={onUpdate}
        />
      </div>
      <div css={styles.historySection}>
        <div css={styles.actionTitle}>처리 이력</div>
        {table.history.length ? (
          [...table.history].reverse().map((entry, index) => (
            <p key={index}>
              <span>{entry.time}</span> {entry.text}
            </p>
          ))
        ) : (
          <p>아직 처리 이력이 없습니다.</p>
        )}
      </div>
    </aside>
  );
}

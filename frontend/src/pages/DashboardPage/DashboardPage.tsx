import type { SerializedStyles } from "@emotion/react";
import { ArrowRight } from "lucide-react";
import * as styles from "../../styles";
import { counts, areaStatus } from "../../utils/inspectionStats";
import { AREAS } from "../../constants/inspection";
import type { Area, Status, Table } from "../../types";
import { Badge } from "../../components/inspection/InspectionVisuals";

interface DashboardPageProps {
  tables: Table[];
  onOpenManage: () => void;
  onSelectArea: (area: Area) => void;
}

const statusStyles: Record<Status, SerializedStyles> = {
  PASS: styles.miniPass,
  FAIL: styles.miniFail,
  REVIEW: styles.miniReview,
  ERROR: styles.miniFail,
  PENDING: styles.miniPending,
};

export function DashboardPage({ tables, onOpenManage, onSelectArea }: DashboardPageProps) {
  return (
    <>
      <div css={styles.sectionHeading}>
        <div>
          <h2>구역별 현황</h2>
          <p>구역을 선택하면 해당 구역의 판독 관리로 이동합니다.</p>
        </div>
        <button css={styles.textButton} onClick={onOpenManage}>
          전체 테이블 보기 <ArrowRight aria-hidden="true" size={13} css={styles.arrowIcon} />
        </button>
      </div>
      <div css={styles.areaGrid}>
        {AREAS.map((area) => {
          const group = tables.filter((table) => table.area === area);
          const count = counts(group);
          const done = group.length - count.PENDING;
          const status = areaStatus(group);
          const inProgress =
            status === "PENDING" && (done > 0 || group.some((table) => table.imageUrl));

          return (
            <button key={area} css={styles.areaCard} onClick={() => onSelectArea(area)}>
              <div css={styles.areaCardHeader}>
                <div>
                  <strong>{area} 구역</strong>
                </div>
                <Badge status={status} label={inProgress ? "진행 중" : undefined} />
              </div>
              <p>
                테이블 {done} / {group.length}개 점검 완료
              </p>
              <div css={styles.areaActivityGrid} aria-label={`${area} 구역 진행 상태`}>
                {group.slice(0, 4).map((table) => (
                  <span
                    key={table.id}
                    css={[styles.activityCell, statusStyles[table.status]]}
                    aria-hidden="true"
                  />
                ))}
              </div>
              <div css={styles.areaCardFooter}>
                <span>
                  정상 {count.PASS} · 이상 {count.FAIL} · 검토 {count.REVIEW + count.ERROR}
                </span>
                <b>
                  자세히 보기 <ArrowRight aria-hidden="true" size={12} css={styles.arrowIcon} />
                </b>
              </div>
            </button>
          );
        })}
      </div>
    </>
  );
}

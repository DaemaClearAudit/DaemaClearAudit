import { useState } from "react";
import * as styles from "../../styles";
import { useInspection } from "../../hooks/useInspection";
import { InspectionStats } from "../../components/inspection/InspectionStats";
import { Button } from "../../components/common/Button/Button";
import { Modal } from "../../components/common/Modal/Modal";
import { AiLiveTestModal, DeskQrModal } from "../../components/inspection/FeedbackToolsModal";
import { DashboardPage } from "../DashboardPage/DashboardPage";
import { ManagePage } from "../ManagePage/ManagePage";
import { ReviewPage } from "../ReviewPage/ReviewPage";
import { ArrowRight, CalendarDays, Plus, QrCode, ScanSearch, Sparkles, X } from "lucide-react";
import { formatDate } from "../../utils/formatDate";
import { inspectionRoutes } from "../../router";
export function InspectionPage() {
  const [qrOpen, setQrOpen] = useState(false);
  const [aiTestOpen, setAiTestOpen] = useState(false);
  const {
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
  } = useInspection();
  return (
    <>
      <header css={styles.header}>
        <div css={styles.brand}>
          <span css={styles.brandMark}>
            <Sparkles aria-hidden="true" size={19} />
          </span>
          <div>
            <b>DaemaCleanAudit</b>
            <small>청소 점검 관리</small>
          </div>
        </div>
      </header>
      <div css={styles.appLayout}>
        <aside css={styles.sidebar}>
          <div css={styles.workspaceLabel}>WORKSPACE</div>
          <nav>
            {inspectionRoutes.map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                aria-current={view === id ? "page" : undefined}
                onClick={() => navigate(id)}
                css={[styles.navItem, view === id ? styles.navItemActive : null]}
              >
                <span css={styles.navIcon}>
                  <Icon aria-hidden="true" size={17} />
                </span>{" "}
                {label}
                {id === "review" && <em>{queue.length}</em>}
              </button>
            ))}
          </nav>
          <div css={styles.sidebarNote}>
            <div css={styles.sidebarNoteIcon}>
              <Sparkles aria-hidden="true" size={20} />
            </div>
            <b>깔끔한 교실의 시작</b>
            <p>
              모든 점검 결과를
              <br />한 곳에서 확인하세요.
            </p>
          </div>
        </aside>
        <main css={styles.mainContent}>
          <div css={styles.pageHeader}>
            <div>
              <div css={styles.pageEyebrow}>INSPECTION DASHBOARD</div>
              <h1>
                {view === "dashboard" ? "전체 현황" : view === "manage" ? "판독 관리" : "검토 대기"}
              </h1>
              <p>
                {view === "dashboard"
                  ? "오늘의 청소 점검 현황을 한눈에 확인하세요."
                  : view === "manage"
                    ? "테이블별 판독 결과를 확인하고 관리하세요."
                    : "확인이 필요한 테이블을 차례대로 검토하세요."}
              </p>
            </div>
            <div css={styles.sessionControls}>
              {session && (
                <select
                  aria-label="검사 회차 선택"
                  value={session.id}
                  onChange={(e) => changeSession(e.target.value)}
                >
                  {data.sessions.map((s, index) => (
                    <option key={s.id} value={s.id}>
                      {index + 1}회차
                      {s.closed ? " · 종료" : ""}
                    </option>
                  ))}
                </select>
              )}
              {!loading && !loadError && session && (
                <button css={styles.secondaryButton} onClick={() => setQrOpen(true)}>
                  <QrCode aria-hidden="true" size={15} css={styles.smallIcon} /> 책상 QR
                </button>
              )}
              {!loading && !loadError && (
                <button css={styles.secondaryButton} onClick={() => setAiTestOpen(true)}>
                  <ScanSearch aria-hidden="true" size={15} css={styles.smallIcon} /> AI 테스트
                </button>
              )}
              {!loading && !loadError && (
                <button css={styles.primaryButton} onClick={() => setDialogOpen(true)}>
                  <Plus aria-hidden="true" size={15} css={styles.smallIcon} /> 새 검사 회차
                </button>
              )}
            </div>
          </div>
          {session && (
            <div css={styles.sessionBanner}>
              <div>
                <span css={styles.calendarIcon}>
                  <CalendarDays aria-hidden="true" size={16} />
                </span>
                <b>{sessionLabel}</b>
                <span>{formatDate(session.date)}</span>
                <span
                  css={[styles.sessionState, session.closed ? styles.closedSessionState : null]}
                >
                  {session.closed ? "종료됨" : "진행 중"}
                </span>
              </div>
              {!session.closed && (
                <button css={styles.sessionToggle} onClick={closeSession}>
                  회차 종료 <ArrowRight aria-hidden="true" size={13} css={styles.arrowIcon} />
                </button>
              )}
            </div>
          )}
          {message && (
            <div css={styles.statusMessage} role="status">
              {message}
              <button onClick={() => setMessage("")} aria-label="닫기">
                <X aria-hidden="true" size={20} />
              </button>
            </div>
          )}
          {loading && (
            <div css={styles.emptyState} role="status">
              점검 데이터를 불러오는 중입니다.
            </div>
          )}
          {loadError && (
            <div css={styles.emptyState}>
              <p role="alert">{loadError}</p>
              <button css={styles.textButton} onClick={loadInspection}>
                다시 시도
              </button>
            </div>
          )}
          {!loading && !loadError && !session && (
            <div css={styles.emptyState}>등록된 검사 회차가 없습니다.</div>
          )}
          {session && <InspectionStats c={c} total={tables.length} />}
          {session && view === "dashboard" && (
            <DashboardPage
              tables={tables}
              onOpenManage={() => navigate("manage")}
              onSelectArea={(area) => navigate("manage", area)}
            />
          )}
          {session && view === "manage" && (
            <ManagePage
              tables={areaTables}
              visibleTables={visible}
              selectedArea={selectedArea}
              filter={filter}
              selected={selected}
              search={search}
              detailOpen={detailOpen}
              closed={session.closed}
              reason={reason}
              sessionDate={session.date}
              onAreaChange={selectArea}
              onFilterChange={setFilter}
              onSelectTable={selectTable}
              onSearchChange={setSearch}
              onDetailToggle={setDetailOpen}
              onReasonChange={setReason}
              onUpdate={updateSelected}
            />
          )}
          {session && view === "review" && (
            <ReviewPage
              tables={tables}
              queue={queue}
              reviewTable={reviewTable}
              closed={session.closed}
              reason={reason}
              sessionDate={session.date}
              onSelectTable={selectTable}
              onReasonChange={setReason}
              onUpdate={updateSelected}
              onOpenManage={() => navigate("manage")}
            />
          )}
        </main>
      </div>
      <Modal
        open={dialogOpen}
        title="새 검사 회차"
        description="새 검사 회차에 A~D 구역의 테이블 16개를 준비합니다."
        onClose={() => setDialogOpen(false)}
      >
        <form onSubmit={createSession}>
          <div css={styles.modalActions}>
            <Button type="button" onClick={() => setDialogOpen(false)} disabled={creatingSession}>
              취소
            </Button>
            <Button variant="primary" disabled={creatingSession}>
              {creatingSession ? "만드는 중…" : "회차 만들기"}
            </Button>
          </div>
        </form>
      </Modal>
      <DeskQrModal open={qrOpen} sessionId={session?.id ?? null} onClose={() => setQrOpen(false)} />
      <AiLiveTestModal open={aiTestOpen} onClose={() => setAiTestOpen(false)} />
    </>
  );
}

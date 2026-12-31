import { useEffect, useState } from "react";
import { Check, Copy, Printer, QrCode, ScanSearch, Upload } from "lucide-react";
import { fetchSessionQrLinks, testPhotoDetection } from "../../api/inspection.api";
import type { AiPhotoTestResult, QrLinkItem } from "../../types";
import { Modal } from "../common/Modal/Modal";
import { Button } from "../common/Button/Button";
import { Badge } from "./InspectionVisuals";
import * as styles from "../../styles";

interface QrModalProps {
  open: boolean;
  sessionId: string | null;
  onClose: () => void;
}

export function DeskQrModal({ open, sessionId, onClose }: QrModalProps) {
  const [items, setItems] = useState<QrLinkItem[]>([]);
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !sessionId) return;
    setLoading(true);
    setError("");
    fetchSessionQrLinks(sessionId)
      .then((res) => {
        setItems(res.items);
        setConfigured(res.configured);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "QR 링크를 불러오지 못했습니다."))
      .finally(() => setLoading(false));
  }, [open, sessionId]);

  const handleCopy = async (item: QrLinkItem) => {
    try {
      await navigator.clipboard.writeText(item.prefill_url);
      setCopiedId(item.table_id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <Modal
      open={open}
      title="책상별 QR 자동 지정"
      description="각 책상에 QR 스티커를 붙여두면 학생이 책상 번호를 직접 입력하지 않아도 구역·자리가 자동 입력됩니다. (번호 미입력 사진도 AI가 번호표를 자동 인식)"
      onClose={onClose}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {!configured && !loading && !error && (
          <div
            style={{
              fontSize: 12.5,
              padding: "9px 12px",
              borderRadius: 10,
              background: "#eff6ff",
              color: "#1d4ed8",
            }}
          >
            현재 데모 폼 URL로 생성 중입니다. <code>backend/.env</code>에 <code>GOOGLE_FORM_URL</code>을 넣으면 실제 제출 폼 링크로 자동 전환됩니다.
          </div>
        )}
        {loading && <p style={{ fontSize: 13.5, color: "#64748b" }}>QR 링크 생성 중…</p>}
        {error && <p style={{ fontSize: 13.5, color: "#dc2626" }}>{error}</p>}
        {!loading && !error && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 8,
              maxHeight: 310,
              overflowY: "auto",
              paddingRight: 4,
            }}
          >
            {items.map((item) => (
              <div
                key={item.table_id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "9px 11px",
                  borderRadius: 10,
                  border: "1px solid #e2e8f0",
                  background: "#f8fafc",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <QrCode size={18} color="#2563eb" />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>{item.table_id}</div>
                    <div style={{ fontSize: 11, color: "#64748b" }}>{item.zone_id}구역 · {item.table_number}번 자동입력</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(item)}
                  style={{
                    border: "1px solid #cbd5e1",
                    background: "#fff",
                    borderRadius: 8,
                    padding: "5px 8px",
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  {copiedId === item.table_id ? <Check size={13} color="#16a34a" /> : <Copy size={13} />}
                  {copiedId === item.table_id ? "복사됨" : "링크"}
                </button>
              </div>
            ))}
          </div>
        )}
        <div css={styles.modalActions}>
          <Button type="button" onClick={() => window.print()}>
            <Printer size={14} style={{ marginRight: 5 }} /> 인쇄
          </Button>
          <Button type="button" variant="primary" onClick={onClose}>
            닫기
          </Button>
        </div>
      </div>
    </Modal>
  );
}

interface AiTestModalProps {
  open: boolean;
  onClose: () => void;
}

export function AiLiveTestModal({ open, onClose }: AiTestModalProps) {
  const [preview, setPreview] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AiPhotoTestResult | null>(null);

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setPreview(URL.createObjectURL(file));
    setRunning(true);
    setError("");
    setResult(null);
    try {
      const data = await testPhotoDetection(file, "DEMO-01");
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI 탐지 테스트에 실패했습니다.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <Modal
      open={open}
      title="AI 물건 탐지 즉석 테스트"
      description="사진 1장을 올리면 허용 물품(노트북·이어폰·마우스)을 제외한 불량·미허용 물품과 위치, 확신도를 즉시 분석합니다."
      onClose={onClose}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <label
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            padding: "16px 14px",
            borderRadius: 12,
            border: "1.5px dashed #94a3b8",
            background: "#f8fafc",
            cursor: "pointer",
            fontWeight: 600,
            fontSize: 13.5,
            color: "#334155",
          }}
        >
          <Upload size={16} />
          {running ? "Gemini 비전 분석 중…" : "테스트할 책상 사진 선택 (JPG / PNG)"}
          <input
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            disabled={running}
            onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
          />
        </label>

        {preview && (
          <img
            src={preview}
            alt="테스트 업로드 사진"
            style={{ width: "100%", maxHeight: 190, objectFit: "cover", borderRadius: 12, border: "1px solid #e2e8f0" }}
          />
        )}

        {error && (
          <div style={{ fontSize: 13, padding: "10px 12px", borderRadius: 10, background: "#fef2f2", color: "#b91c1c" }}>
            {error}
          </div>
        )}

        {result && (
          <div style={{ padding: 14, borderRadius: 12, border: "1px solid #e2e8f0", background: "#f8fafc", display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 14 }}>
                <ScanSearch size={16} color="#2563eb" /> 판정 결과 ({result.model})
              </span>
              <Badge status={result.status} />
            </div>
            <div style={{ fontSize: 13.5, color: "#1e293b", lineHeight: 1.5 }}>{result.reason}</div>
            <div style={{ fontSize: 12, color: "#64748b", display: "flex", gap: 12, flexWrap: "wrap" }}>
              <span>신뢰도: <b>{Math.round(result.confidence * 100)}%</b></span>
              <span>화질: <b>{result.image_quality}</b></span>
              {result.detected_table_id && <span>인식된 책상 번호: <b>{result.detected_table_id}</b></span>}
              {result.has_person && <span>얼굴 감지: <b>예 (재제출 필요)</b></span>}
            </div>
            {result.violations.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {result.violations.map((v, i) => (
                  <span
                    key={`${v.type}-${i}`}
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      padding: "4px 9px",
                      borderRadius: 999,
                      background: "rgba(220, 38, 38, 0.1)",
                      color: "#b91c1c",
                    }}
                  >
                    {v.label}{v.item_name ? `(${v.item_name})` : ""} ×{v.count}{v.location ? ` · ${v.location}` : ""}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        <div css={styles.modalActions}>
          <Button type="button" variant="primary" onClick={onClose}>
            닫기
          </Button>
        </div>
      </div>
    </Modal>
  );
}

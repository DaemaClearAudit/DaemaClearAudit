import * as styles from "../../styles";
import type { SerializedStyles } from "@emotion/react";
import { Image, ImagePlus } from "lucide-react";
import { useState } from "react";
import { STATUS_INFO } from "../../constants/inspection";
import type { Status, Table } from "../../types";
const badgeColors: Record<Status, SerializedStyles> = {
  PASS: styles.badgePass,
  FAIL: styles.badgeFail,
  REVIEW: styles.badgeReview,
  ERROR: styles.badgeFail,
  PENDING: styles.badgePending,
};
export const Badge = ({ status, label }: { status: Status; label?: string }) => (
  <span css={[styles.badge, badgeColors[status]]}>{label ?? STATUS_INFO[status][0]}</span>
);
export function Photo({ table, large = false }: { table: Table; large?: boolean }) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const [revealedImageUrl, setRevealedImageUrl] = useState<string | null>(null);
  const imageUrl = table.imageUrl;
  // 얼굴이 찍힌 사진은 흐리게 보여주고, 상세 화면에서만 원본을 볼 수 있게 한다.
  const hidePerson = Boolean(table.hasPerson) && revealedImageUrl !== imageUrl;
  const waitingForPhoto = !imageUrl && table.status === "PENDING";

  return (
    <div
      css={[
        styles.photo,
        large ? styles.largePhoto : null,
        waitingForPhoto ? styles.pendingPhoto : null,
      ]}
      data-photo={large ? "large" : "default"}
    >
      {imageUrl && imageUrl !== failedImageUrl ? (
        <>
          <img
            key={imageUrl}
            css={[
              styles.submittedPhoto,
              large ? styles.submittedPhotoLarge : null,
              hidePerson ? styles.blurredPhoto : null,
            ]}
            src={imageUrl}
            alt={
              hidePerson
                ? `${table.id} 제출 사진 (얼굴이 찍혀 흐리게 표시)`
                : `${table.id} 제출 사진`
            }
            loading={large ? "eager" : "lazy"}
            onError={() => setFailedImageUrl(imageUrl)}
          />
          {hidePerson && (
            <div css={styles.personNotice}>
              <strong>얼굴이 찍힌 사진이에요</strong>
              {large && (
                <button type="button" onClick={() => setRevealedImageUrl(imageUrl)}>
                  원본 보기
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <div css={styles.photoSymbol} data-photo="symbol">
            {waitingForPhoto ? (
              <ImagePlus aria-hidden="true" size={large ? 34 : 23} strokeWidth={1.5} />
            ) : (
              <Image aria-hidden="true" size={large ? 34 : 23} strokeWidth={1.5} />
            )}
          </div>
          <strong>
            {imageUrl
              ? "사진을 불러오지 못했어요"
              : waitingForPhoto
                ? "아직 제출된 사진이 없어요"
                : "표시할 사진이 없어요"}
          </strong>
          {imageUrl && <span>잠시 후 새로고침해 주세요</span>}
        </>
      )}
    </div>
  );
}

import styled from "@emotion/styled";
import { useState } from "react";

/** 확대·돌리기 버튼. 사진에 마우스를 올리거나 키보드로 버튼에 왔을 때만 보임 */
const PhotoTools = styled.div`
  position: absolute;
  top: 10px;
  right: 10px;
  display: flex;
  gap: 6px;
  opacity: 0;
  transition: opacity 0.15s;

  /* 터치 화면은 마우스를 올릴 수 없으므로 늘 보여 줌 */
  @media (hover: none) {
    opacity: 1;
  }

  button {
    min-width: 32px;
    height: 32px;
    padding: 0 10px;
    border: none;
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.6);
    color: #fff;
    font: inherit;
    ${({ theme }) => theme.typography.label}
    cursor: pointer;
  }

  button:hover {
    background: rgba(0, 0, 0, 0.8);
  }

  button:focus-visible {
    outline: 2px solid #fff;
  }
`;

const PhotoBox = styled.section`
  position: relative;
  border-radius: ${({ theme }) => theme.radius.md};
  background: #4a3f37;
  overflow: hidden;

  &:hover .photo-tools,
  .photo-tools:has(:focus-visible) {
    opacity: 1;
  }
`;

const PhotoStage = styled.div<{ $sideways: boolean; $zoomed: boolean }>`
  container-type: size;
  display: flex;
  align-items: center;
  justify-content: center;
  height: var(--photo-height, 380px);
  /* 돌리기 전 크기로 스크롤이 생기지 않게, 확대했을 때만 스크롤 */
  overflow: ${({ $zoomed }) => ($zoomed ? "auto" : "hidden")};
  padding: 16px;

  /* 옆으로 누운 사진은 가로세로를 바꿔 재야 칸을 넘치지 않음 */
  img {
    flex: none;
    max-width: ${({ $sideways }) => ($sideways ? "100cqh" : "100cqw")};
    max-height: ${({ $sideways }) => ($sideways ? "100cqw" : "100cqh")};
    object-fit: contain;
    transition: transform 0.15s;
    cursor: zoom-in;
  }
`;

/** 원본 사진. 확대·돌리기 */
export function PhotoPanel({
  url,
  alt,
  onOpen,
}: {
  url: string;
  alt: string;
  /** 사진을 눌러 크게 보기. 지금 돌려 둔 각도(0·90·180·270)를 넘김 */
  onOpen: (rotate: number) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [rotate, setRotate] = useState(0);

  return (
    <PhotoBox aria-label="원본 사진">
      <PhotoStage $sideways={rotate % 180 !== 0} $zoomed={zoom > 1}>
        <img
          src={url}
          alt={alt}
          style={{ transform: `rotate(${rotate}deg) scale(${zoom})` }}
          onClick={() => onOpen(rotate)}
        />
      </PhotoStage>
      <PhotoTools className="photo-tools">
        <button
          type="button"
          aria-label="사진 확대"
          onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
        >
          +
        </button>
        <button
          type="button"
          aria-label="사진 축소"
          onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
        >
          −
        </button>
        <button
          type="button"
          aria-label="사진 돌리기"
          onClick={() => setRotate((r) => (r + 90) % 360)}
        >
          ↻
        </button>
      </PhotoTools>
    </PhotoBox>
  );
}

/** 크게 보기 창에서 사진 말고 차지하는 높이: 창 바깥 여백 40 + 제목 60 + 아래 여백 20 */
const DIALOG_CHROME = 120;

const RotatedBox = styled.div`
  position: relative;
  margin: 0 auto 16px;
  overflow: hidden;
  border-radius: 8px;

  img {
    position: absolute;
    top: 50%;
    left: 50%;
  }
`;

/** 크게 보기 창의 사진. 돌려 둔 각도 그대로, 창 안에서 스크롤 없이 한눈에 보이게 맞춤 */
export function RotatedPhoto({
  url,
  alt,
  rotate,
}: {
  url: string;
  alt: string;
  rotate: number;
}) {
  // 돌린 모습은 자리 크기에 반영되지 않으므로, 옆으로 누운 사진은 가로세로 비율로 자리를 직접 잡음
  const [ratio, setRatio] = useState(1);
  const sideways = rotate % 180 !== 0;
  const shown = sideways ? 1 / ratio : ratio;

  return (
    <RotatedBox
      style={{
        aspectRatio: shown,
        width: `min(100%, calc((100vh - ${DIALOG_CHROME}px) * ${shown}))`,
      }}
    >
      <img
        src={url}
        alt={alt}
        onLoad={(e) => {
          const { naturalWidth, naturalHeight } = e.currentTarget;
          if (naturalWidth && naturalHeight) setRatio(naturalWidth / naturalHeight);
        }}
        style={{
          width: sideways ? `${ratio * 100}%` : "100%",
          maxWidth: "none",
          transform: `translate(-50%, -50%) rotate(${rotate}deg)`,
        }}
      />
    </RotatedBox>
  );
}

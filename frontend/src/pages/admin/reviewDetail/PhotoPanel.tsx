import styled from "@emotion/styled";
import { useState } from "react";

const PhotoBox = styled.section`
  position: relative;
  margin-bottom: 16px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: #4a3f37;
  overflow: hidden;
`;

const PhotoStage = styled.div<{ $open: boolean }>`
  display: ${({ $open }) => ($open ? "flex" : "none")};
  align-items: center;
  justify-content: center;
  height: 380px;
  overflow: auto;
  padding: 16px;

  img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    transition: transform 0.15s;
    cursor: zoom-in;
  }
`;

const PhotoTools = styled.div<{ $open: boolean }>`
  position: ${({ $open }) => ($open ? "absolute" : "static")};
  top: 10px;
  right: 10px;
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  padding: ${({ $open }) => ($open ? 0 : "8px 10px")};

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

const PhotoFolded = styled.span`
  margin-right: auto;
  align-self: center;
  ${({ theme }) => theme.typography.bodySub}
  color: #fff;
`;

/** 원본 사진. 확대·돌리기·접기 */
export function PhotoPanel({
  url,
  alt,
  onOpen,
}: {
  url: string;
  alt: string;
  /** 사진을 눌러 크게 보기 */
  onOpen: () => void;
}) {
  const [photoOpen, setPhotoOpen] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [rotate, setRotate] = useState(0);

  return (
    <PhotoBox aria-label="원본 사진">
      <PhotoStage $open={photoOpen}>
        <img
          src={url}
          alt={alt}
          style={{ transform: `rotate(${rotate}deg) scale(${zoom})` }}
          onClick={onOpen}
        />
      </PhotoStage>
      <PhotoTools $open={photoOpen}>
        {photoOpen ? (
          <>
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
            <button type="button" onClick={() => setPhotoOpen(false)}>
              사진 접기
            </button>
          </>
        ) : (
          <>
            <PhotoFolded>원본 사진을 접었습니다.</PhotoFolded>
            <button type="button" onClick={() => setPhotoOpen(true)}>
              사진 펼치기
            </button>
          </>
        )}
      </PhotoTools>
    </PhotoBox>
  );
}

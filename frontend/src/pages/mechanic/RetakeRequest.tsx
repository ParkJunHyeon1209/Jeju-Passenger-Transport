import styled from '@emotion/styled'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { formatDateTime } from '@/lib/format'
import { RETAKE_CHECKS, RETAKE_TITLE, retakeProblem } from '@/lib/retake'
import type { DocumentDetail } from '@/types/domain'
import { MobileLead, MobileTitle } from './mobileUi'

/**
 * AI 판독이 사진 상태 때문에 다시 찍기를 요청한 문서 화면(M-08, 백엔드 PR #15).
 * 서버는 사진을 크기 → 밝기 → 선명도 → OCR 글자 인식 순서로 보고 처음 걸린 곳에서 멈춘다(PhotoQuality.judge).
 * 그래서 걸린 항목 앞은 통과(✓), 걸린 항목은 문제(!), 그 뒤는 보지 않았으니 보여 주지 않는다.
 */

const Photo = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  width: 100%;
  height: 230px;
  padding: 0;
  border: none;
  border-radius: ${({ theme }) => theme.radius.lg};
  overflow: hidden;
  background: #3d4248;
  cursor: zoom-in;

  img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }

  span {
    position: absolute;
    right: 10px;
    bottom: 10px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 8px;
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.6);
    color: #fff;
    ${({ theme }) => theme.typography.caption}
  }
`

const Warning = styled.section`
  padding: 16px;
  border: 1px solid ${({ theme }) => theme.status.warning.border};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.status.warning.bg};

  h2 {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 0 6px;
    ${({ theme }) => theme.typography.sectionTitle}
    color: ${({ theme }) => theme.status.warning.fg};
  }

  p {
    margin: 0;
    ${({ theme }) => theme.typography.bodyLarge}
    color: ${({ theme }) => theme.colors.text};
  }

  small {
    display: block;
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px dashed ${({ theme }) => theme.status.warning.border};
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.status.warning.fg};
  }
`

/** 항목 수만큼 한 줄에(4개일 때만 2×2) */
const Checks = styled.ul<{ $count: number }>`
  display: grid;
  grid-template-columns: repeat(${({ $count }) => ($count === 4 ? 2 : $count)}, 1fr);
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
`

const Check = styled.li<{ $bad: boolean }>`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 44px;
  border-radius: ${({ theme }) => theme.radius.md};
  border: 1px solid ${({ theme, $bad }) => ($bad ? theme.status.warning.border : theme.status.success.border)};
  background: #fff;
  ${({ theme }) => theme.typography.rowTitle}
  color: ${({ theme, $bad }) => ($bad ? theme.status.warning.fg : theme.status.success.fg)};
`

/** 다시 찍기를 크게, 등록 취소를 그 아래에. 칩·안내를 가리지 않게 sticky로 두지 않음 */
const Actions = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
`

type Props = {
  doc: DocumentDetail
  onReshoot: () => void
  onWithdraw: () => void
  onPhoto: () => void
}

export function RetakeRequest({ doc, onReshoot, onWithdraw, onPhoto }: Props) {
  const problem = retakeProblem(doc.retakeReason)
  const failedAt = problem ? RETAKE_CHECKS.findIndex((c) => c.problem === problem) : -1
  const shown = failedAt >= 0 ? RETAKE_CHECKS.slice(0, failedAt + 1) : []

  return (
    <>
      <div>
        <MobileTitle>{doc.direction === 'IN' ? '입고 등록' : '출고 등록'}</MobileTitle>
        <MobileLead>AI가 사진을 다시 찍어 달라고 했어요 · {formatDateTime(doc.registeredAt)} 등록</MobileLead>
      </div>

      <Photo type="button" onClick={onPhoto} aria-label="찍은 사진 크게 보기">
        {doc.photoUrl && <img src={doc.photoUrl} alt="" />}
        <span>
          <Icon name="zoom" size={14} />
          크게 보기
        </span>
      </Photo>

      <Warning role="alert">
        <h2>
          <Icon name="alert" size={20} />
          {problem ? RETAKE_TITLE[problem] : '사진을 다시 찍어 주세요'}
        </h2>
        <p>{doc.retakeReason}</p>
        <small>
          다시 찍거나 등록을 취소하기 전에는 관리팀으로 넘어가지 않고, ‘출고 등록 모두 완료’로 마감할 수 없어요.
        </small>
      </Warning>

      {shown.length > 0 && (
        <Checks $count={shown.length} aria-label="사진 상태 검사 결과">
          {shown.map((c, i) => {
            const bad = i === failedAt
            return (
              <Check key={c.problem} $bad={bad}>
                {bad ? '!' : <Icon name="check" size={16} />} {c.label}
                <span className="sr-only">{bad ? ' 문제 있음' : ' 통과'}</span>
              </Check>
            )
          })}
        </Checks>
      )}

      <Actions>
        <Button size="lg" variant="primary" icon="camera" block onClick={onReshoot}>
          다시 찍기
        </Button>
        <Button size="lg" variant="secondary" block onClick={onWithdraw}>
          등록 취소
        </Button>
      </Actions>
    </>
  )
}

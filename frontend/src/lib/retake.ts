/** AI 판독의 다시 찍기 요청(백엔드 PR #15) 사유 해석. 화면 RetakeRequest에서 씀 */

export type RetakeProblem = 'SMALL' | 'DARK' | 'BLURRY' | 'UNREADABLE'

export const RETAKE_CHECKS: { problem: RetakeProblem; label: string }[] = [
  { problem: 'SMALL', label: '크기' },
  { problem: 'DARK', label: '밝기' },
  { problem: 'BLURRY', label: '선명도' },
  { problem: 'UNREADABLE', label: '글자 인식' },
]

export const RETAKE_TITLE: Record<RetakeProblem, string> = {
  SMALL: '사진이 너무 작아요',
  DARK: '사진이 너무 어두워요',
  BLURRY: '사진이 흐려요',
  UNREADABLE: '글자를 알아보기 어려워요',
}

/**
 * 서버는 걸린 이유 대신 문장(retake.* 설정)만 내려주므로, 기본 문장의 핵심어로 이유를 짐작한다.
 * 관리자가 문장을 바꿔 핵심어가 없으면 null(제목을 일반 문구로 두고 항목 표시는 생략).
 */
export function retakeProblem(reason: string | null | undefined): RetakeProblem | null {
  if (!reason) return null
  if (/작아|작은 사진|가까이/.test(reason)) return 'SMALL'
  if (/어두/.test(reason)) return 'DARK'
  if (/흐려|흐린|흐림|초점/.test(reason)) return 'BLURRY'
  if (/알아보기|읽지 못|인식/.test(reason)) return 'UNREADABLE'
  return null
}

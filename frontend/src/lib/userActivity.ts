import { IN_PANE } from '@/lib/pageWindow'

/**
 * 사람이 화면을 쓰고 있는지. 자동 새로고침만 오가는 동안에는 서버가 쓰지 않는 시간으로 세어야
 * 자동 로그아웃(관리팀 30분)이 되므로, 마지막 요청 뒤에 누르거나 입력한 것이 있는지 기억함.
 * 마우스 이동은 화면이 바뀌기만 해도 브라우저가 만들어 낼 수 있어 세지 않음
 */
const INPUTS = ['pointerdown', 'keydown', 'wheel', 'touchmove']
/** 나란히 보기의 오른쪽(iframe)에서 쓴 것을 왼쪽에도 알리는 이벤트. 자동 새로고침은 주로 왼쪽이 함 */
const USED_IN_PANE = 'jeju-used-in-pane'

// 화면을 막 연 것도 쓴 것으로 봄
let used = true
export const markUsed = () => {
  used = true
}

for (const type of INPUTS) {
  window.addEventListener(
    type,
    () => {
      markUsed()
      if (IN_PANE) window.parent.dispatchEvent(new Event(USED_IN_PANE))
    },
    { capture: true, passive: true },
  )
}
window.addEventListener(USED_IN_PANE, markUsed)

/** 서버가 마지막으로 "사용"으로 친 시각. 같은 로그인을 쓰는 다른 창과 함께 봐야 해서 localStorage에 둠 */
const LAST_USED = 'jeju-last-used'
export const lastUsedAt = () => Number(localStorage.getItem(LAST_USED))
export function recordUse(at: number) {
  if (at > lastUsedAt()) localStorage.setItem(LAST_USED, String(at))
}

/** 지난번에 물어본 뒤로 사람이 화면을 썼는지. 물어보면 다시 안 쓴 상태로 돌아감 */
export function takeUserActivity() {
  const result = used
  used = false
  return result
}

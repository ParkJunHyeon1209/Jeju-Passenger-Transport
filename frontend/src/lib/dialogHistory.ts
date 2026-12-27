import type { createBrowserRouter } from 'react-router'

/**
 * 창(모달)을 브라우저 기록에 남겨, 뒤로 가기를 누르면 화면을 떠나지 않고 창만 닫히게 함.
 *
 * 창이 열리면 같은 주소의 기록을 하나 쌓고(history.state에 몇 번째 창인지 표시), 뒤로 가면 그 창을 닫음.
 * 버튼·Esc로 닫으면 쌓은 기록을 되돌려, 닫은 뒤 뒤로 가기를 두 번 눌러야 하는 일이 없게 함.
 * 주소는 그대로라 이 기록 사이의 이동은 라우터에 알리지 않음(화면을 다시 그리거나 스크롤을 옮기지 않게).
 */

const DEPTH = 'dialogDepth'
/** 되돌렸는데 브라우저가 답하지 않을 때 화면 이동이 멈춰 있지 않게 기다리는 한도(ms) */
const REWIND_TIMEOUT = 1000

type Close = () => void
type Router = ReturnType<typeof createBrowserRouter>

/** 기록에 남길 열린 창. 연 순서대로 */
let open: Close[] = []
/** 진행 중인 화면 이동 수. 이동하는 동안에는 창 기록을 새로 쌓지 않음 */
let leaving = 0
/** 기록을 되돌리는 중이면 끝나는 때 */
let rewinding: Promise<void> | null = null
let finishRewind: (() => void) | null = null
/** 마지막으로 쌓았을 때의 전체 기록 수 */
let pushedLength = 0
/** 마지막으로 있던 기록이 몇 번째 창의 것이었는지. popstate는 옮긴 뒤에 와서 따로 기억함 */
let lastDepth = 0

/** 지금 기록이 몇 번째 창의 것인지. 화면의 기록이면 0 */
const depth = (): number => window.history.state?.[DEPTH] ?? 0

function setDepth(method: 'pushState' | 'replaceState', value: number) {
  window.history[method]({ ...window.history.state, [DEPTH]: value || undefined }, '')
  lastDepth = value
}

function rewind(count: number) {
  rewinding = new Promise((resolve) => {
    const timer = window.setTimeout(() => finishRewind?.(), REWIND_TIMEOUT)
    finishRewind = () => {
      window.clearTimeout(timer)
      rewinding = finishRewind = null
      resolve()
    }
  })
  window.history.go(-count)
}

/** 쌓인 기록 수를 열린 창 수에 맞춤 */
function sync() {
  if (rewinding) return
  const now = depth()
  const target = leaving > 0 ? 0 : open.length
  if (target > now) {
    for (let d = now + 1; d <= target; d++) setDepth('pushState', d)
    pushedLength = window.history.length
  } else if (target < now) {
    // 나란히 보기의 두 화면은 기록을 함께 씀. 그 사이 다른 쪽이 이동했으면 되돌릴 때 그쪽이 뒤로 가므로 표시만 지움
    if (pushedLength > 0 && window.history.length > pushedLength) setDepth('replaceState', target)
    else rewind(now - target)
  }
}

/** 창이 열렸음을 알림. 돌려준 함수는 닫혔을 때 부름 */
export function trackDialog(close: Close) {
  const entry = () => close()
  open.push(entry)
  // 창이 다른 창으로 바뀔 때(닫힘+열림) 기록을 되돌렸다 다시 쌓지 않게, 모아서 한 번에 맞춤
  queueMicrotask(sync)
  return () => {
    open = open.filter((e) => e !== entry)
    queueMicrotask(sync)
  }
}

/** 라우터에 창 기록을 이어 줌. 앱에서 한 번만 부름 */
export function connectDialogHistory(router: Router) {
  window.addEventListener(
    'popstate',
    (e) => {
      const now = depth()
      const samePage = (window.history.state?.key ?? 'default') === router.state.location.key
      // 창 기록에서 다른 화면으로 떠난 것이 아니면 라우터에 알리지 않음
      if (now > 0 || (samePage && lastDepth > 0)) e.stopImmediatePropagation()
      lastDepth = now

      if (finishRewind) {
        finishRewind()
      } else {
        // 뒤로 가기로 지나온 창을 위에서부터 닫음
        for (const close of open.slice(now).reverse()) close()
      }
      // 저장 중이라 닫히지 않은 창은 다시 쌓고, 앞으로 가기로 온 이미 닫힌 창의 기록에서는 되돌아감
      window.setTimeout(sync)
    },
    true,
  )

  // 창 기록 위에서 이동하면 뒤로 가기에 빈 단계가 남으므로, 먼저 되돌린 뒤 이동함
  const navigate = router.navigate as (...args: unknown[]) => Promise<void>
  router.navigate = (async (...args: unknown[]) => {
    const before = [...open]
    const from = router.state.location.pathname
    leaving++
    try {
      sync()
      while (rewinding) await rewinding
      await navigate(...args)
    } finally {
      leaving--
      // 떠난 화면의 창은 곧 사라지므로 새 화면 위에 쌓지 않음
      if (router.state.location.pathname !== from) open = open.filter((e) => !before.includes(e))
      sync()
    }
  }) as Router['navigate']

  // 창을 띄운 채 새로고침하면 창은 사라지고 기록만 남아 있음
  lastDepth = depth()
  sync()
}

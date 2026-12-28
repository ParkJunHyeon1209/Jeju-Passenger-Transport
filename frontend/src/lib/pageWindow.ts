import type { PageTab } from '@/stores/usePageTabsStore'

/**
 * 탭을 나란히 보거나 새 창으로 떼어 낼 때 쓰는 창 구분과 창끼리 주고받는 말.
 * 오른쪽 화면은 같은 앱을 iframe으로 한 번 더 띄운 것. 주소·스크롤·대화상자·화면 폭 기준이 좌우 따로 움직임.
 * 배포할 때 웹 서버가 X-Frame-Options: DENY를 보내면 오른쪽이 비므로 SAMEORIGIN이어야 함
 */
export const PANE_NAME = 'jeju-pane'
/** 나란히 보기의 오른쪽 화면 안에서 돌고 있는지 */
export const IN_PANE = window.self !== window.top && window.name === PANE_NAME

export const STORAGE = {
  tabs: IN_PANE ? 'jeju.admin.pageTabs.pane' : 'jeju.admin.pageTabs',
  paneTabs: 'jeju.admin.pageTabs.pane',
  split: 'jeju.admin.split',
}

const DETACHED = 'jeju-detached-'
const DETACHED_KEY = 'jeju.admin.detached'

// window.open은 sessionStorage를 복사해 줌. 떼어 낸 창은 원래 창의 탭 없이 시작해야 하므로 처음 한 번 비움.
// 저장소(store)들이 읽기 전에 해야 해서 이 파일을 불러올 때 바로 함
if (window.name.startsWith(DETACHED) && sessionStorage.getItem(DETACHED_KEY) !== window.name) {
  for (const key of [STORAGE.tabs, STORAGE.paneTabs, STORAGE.split]) sessionStorage.removeItem(key)
  sessionStorage.setItem(DETACHED_KEY, window.name)
}

/** 새 브라우저 창으로 엶. 팝업이 막혀 있으면 false */
export function openWindow(url: string) {
  const width = Math.min(1280, window.screen.availWidth)
  const height = Math.min(900, window.screen.availHeight)
  return window.open(url, `${DETACHED}${Date.now()}`, `popup,width=${width},height=${height}`) !== null
}

export type PaneMessage =
  /** 탭을 이 화면에서 열어 줘(양방향) */
  | { type: 'open'; tab: PageTab }
  /** 오른쪽이 지금 보는 주소. 새로고침했을 때 다시 열려고 */
  | { type: 'at'; url: string }
  /** 나란히 보기를 끝냄. 남은 탭은 왼쪽으로 옮김 */
  | { type: 'close'; tabs: PageTab[] }
  /** 오른쪽에서 로그인이 풀림. reason은 서버가 끝낸 까닭(스스로 로그아웃했으면 null) */
  | { type: 'signedOut'; reason: string | null }

const otherWindow = () => (IN_PANE ? window.parent : document.querySelector<HTMLIFrameElement>(`iframe[name="${PANE_NAME}"]`)?.contentWindow)

export function sendToOther(message: PaneMessage) {
  otherWindow()?.postMessage(message, window.location.origin)
}

/** 반대쪽 화면이 보낸 말만 받음 */
export function listenToOther(onMessage: (message: PaneMessage) => void) {
  const handler = (e: MessageEvent) => {
    if (e.origin === window.location.origin && e.source && e.source === otherWindow()) onMessage(e.data as PaneMessage)
  }
  window.addEventListener('message', handler)
  return () => window.removeEventListener('message', handler)
}

/** 끌고 있는 탭의 자료 형식. 다른 창·다른 프로그램의 끌기와 구분 */
export const TAB_DRAG_TYPE = 'application/x-jeju-page-tab'
/** 이 화면에서 끌기 시작했는지. 끄는 동안에는 자료 내용을 읽을 수 없어 따로 기억함 */
export const tabDrag = { own: false }

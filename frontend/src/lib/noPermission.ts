import { toast, useToastStore } from '@/components/ui/Toast'

export const NO_PERMISSION_MESSAGE = '이 기능은 서버 관리자만 이용할 수 있습니다.'

/** 권한 안내 토스트. 여러 번 눌러도 쌓이지 않게 같은 문구의 앞의 것은 지움 */
function toastOnce(message: string) {
  const { items, remove } = useToastStore.getState()
  items.filter((t) => t.message === message).forEach((t) => remove(t.id))
  toast(message, 'warning')
}

/** 서버 관리자만 쓰는 기능을 다른 사람이 눌렀을 때 */
export const toastNoPermission = () => toastOnce(NO_PERMISSION_MESSAGE)

/** 로그인한 사람이 다른 팀의 화면에 주소로 들어왔을 때 */
export const toastWrongTeam = (team: '정비팀' | '관리팀') => toastOnce(`${team}만 이용할 수 있는 화면입니다.`)

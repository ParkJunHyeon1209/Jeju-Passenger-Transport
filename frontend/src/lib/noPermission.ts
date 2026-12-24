import { toast, useToastStore } from '@/components/ui/Toast'

export const NO_PERMISSION_MESSAGE = '이 기능은 서버 관리자만 이용할 수 있습니다.'

/** 서버 관리자만 쓰는 기능을 다른 사람이 눌렀을 때 띄우는 토스트. 여러 번 눌러도 쌓이지 않게 앞의 것은 지움 */
export function toastNoPermission() {
  const { items, remove } = useToastStore.getState()
  items.filter((t) => t.message === NO_PERMISSION_MESSAGE).forEach((t) => remove(t.id))
  toast(NO_PERMISSION_MESSAGE, 'warning')
}

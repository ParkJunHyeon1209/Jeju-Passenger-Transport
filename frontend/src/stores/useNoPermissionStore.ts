import { create } from 'zustand'

interface NoPermissionState {
  open: boolean
  show: () => void
  close: () => void
}

/** ‘권한 없음’ 창. 버튼·탭·메뉴 어디서 눌러도 AdminLayout에 있는 창 하나를 띄움 */
export const useNoPermissionStore = create<NoPermissionState>()((set) => ({
  open: false,
  show: () => set({ open: true }),
  close: () => set({ open: false }),
}))

import { useAuthStore } from '@/stores/useAuthStore'

/** 서버 관리자인지. 화면 표시용이고 실제 권한 검사는 서버가 함 */
export const useIsServerAdmin = () => useAuthStore((s) => s.user?.role === 'SERVER_ADMIN')

import { MutationCache, QueryClient } from '@tanstack/react-query'
import { ApiError } from './client'

/** 자동 갱신 주기(ms). PRD 부록 A R-22 제안값이며 팀 결정에 따라 조정 */
export const REFETCH_INTERVAL = {
  readingStatus: 3_000,
  reviewList: 15_000,
  dashboard: 30_000,
  mechanicStock: 60_000,
  /** 정비원 홈의 다시 찍어야 할 문서(반려·재촬영 요구) */
  mechanicRejected: 30_000,
  /** 정비원 확인 대기 문서(3분 뒤 관리팀으로 자동으로 넘어가는지 보기) */
  mechanicConfirm: 10_000,
} as const

/** 나란히 보기의 반대쪽 화면, 새 창으로 떼어 낸 화면에 저장 소식을 알림 */
const saved = new BroadcastChannel('jeju-saved')

export const queryClient = new QueryClient({
  mutationCache: new MutationCache({ onSuccess: () => saved.postMessage(null) }),
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      // 창으로 돌아오면 다시 조회(R-22). 화면이 안 보일 때는 자동 갱신을 멈춤
      refetchOnWindowFocus: true,
      refetchIntervalInBackground: false,
      // 4xx(권한·검증·충돌)는 다시 시도해도 같으므로 재시도하지 않음
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status < 500) return false
        return failureCount < 1
      },
    },
    mutations: {
      retry: false,
    },
  },
})

// 다른 화면에서 저장하면 여기서 보고 있는 내용도 다시 불러옴
saved.onmessage = () => void queryClient.invalidateQueries()

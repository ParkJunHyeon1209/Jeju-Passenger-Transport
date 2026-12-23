import { Button } from '@/components/ui/Button'
import { useIsServerAdmin } from '@/hooks/useIsServerAdmin'
import { useNoPermissionStore } from '@/stores/useNoPermissionStore'

interface Props {
  label: string
  onClick: () => void
  disabled?: boolean
}

/** 파일 불러오기 버튼(서버 관리자만). 모두에게 똑같이 보이고, 다른 사람이 누르면 ‘권한 없음’ 창을 띄움 */
export function ImportButton({ label, onClick, disabled }: Props) {
  const allowed = useIsServerAdmin()
  const showNoPermission = useNoPermissionStore((s) => s.show)
  return (
    <Button icon="file" onClick={allowed ? onClick : showNoPermission} disabled={disabled}>
      {label}
    </Button>
  )
}

import styled from '@emotion/styled'
import { Button } from '@/components/ui/Button'
import { DeniedLabel, deniedStyle } from '@/components/ui/Denied'
import { useIsServerAdmin } from '@/hooks/useIsServerAdmin'
import { toastNoPermission } from '@/lib/noPermission'

interface Props {
  label: string
  onClick: () => void
  disabled?: boolean
}

const BlockedButton = styled(Button)`
  ${deniedStyle}
`

/** 파일 불러오기 버튼(서버 관리자만). 다른 사람에게는 마우스를 올리면 ‘권한 없음’으로 바뀌고, 누르면 토스트로 안내함 */
export function ImportButton({ label, onClick, disabled }: Props) {
  const allowed = useIsServerAdmin()
  if (allowed) {
    return (
      <Button icon="file" onClick={onClick} disabled={disabled}>
        {label}
      </Button>
    )
  }
  return (
    <BlockedButton icon="file" onClick={toastNoPermission} disabled={disabled} aria-disabled="true">
      {label}
      <DeniedLabel />
    </BlockedButton>
  )
}

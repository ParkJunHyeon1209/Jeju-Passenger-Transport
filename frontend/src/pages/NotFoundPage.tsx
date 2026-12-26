import { LinkButton } from '@/components/ui/Button'
import { MessagePage } from '@/components/ui/MessagePage'

export function NotFoundPage() {
  return (
    <MessagePage code="404" title="페이지를 찾을 수 없습니다" description="주소가 바뀌었거나 없는 화면입니다.">
      <LinkButton to="/" variant="primary" size="lg">
        첫 화면으로
      </LinkButton>
    </MessagePage>
  )
}

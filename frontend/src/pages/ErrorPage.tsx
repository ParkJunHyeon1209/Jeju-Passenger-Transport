import logoUrl from '@/assets/logo.svg'
import { Button, LinkButton } from '@/components/ui/Button'
import { MessagePage } from '@/components/ui/MessagePage'

/** 화면을 그리다 오류가 났을 때. 자세한 내용은 React가 브라우저 콘솔에 남기므로 화면에는 할 일만 보여 줌 */
export function ErrorPage({ fullScreen }: { fullScreen?: boolean }) {
  return (
    <MessagePage
      fullScreen={fullScreen}
      title="화면을 표시하지 못했습니다"
      description="다시 불러와도 같으면 화면 이름과 시각을 서버 관리자에게 알려 주세요."
    >
      <Button variant="primary" size="lg" icon="refresh" onClick={() => window.location.reload()}>
        다시 불러오기
      </Button>
      <LinkButton to="/" size="lg">
        <img src={logoUrl} alt="" width={20} height={20} />
        첫 화면으로
      </LinkButton>
    </MessagePage>
  )
}

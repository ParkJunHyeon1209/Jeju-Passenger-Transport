import styled from '@emotion/styled'
import { useEffect, useState, type ChangeEvent } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { useRegisterDocumentMutation } from '@/api/queries'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { errorMessage, Spinner } from '@/components/ui/States'
import { toast } from '@/components/ui/Toast'
import { resizeImage, samplePhoto } from '@/lib/image'
import type { Direction } from '@/types/domain'
import { BackLink, MobileLead, MobileTitle, Notice, Panel, Stack } from './mobileUi'

const Capture = styled.label`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 260px;
  border: 2px dashed ${({ theme }) => theme.colors.borderStrong};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: #fff;
  color: ${({ theme }) => theme.colors.textBody};
  ${({ theme }) => theme.typography.bodyLarge}
  text-align: center;
  cursor: pointer;

  strong {
    ${({ theme }) => theme.typography.sectionTitle}
    color: ${({ theme }) => theme.colors.text};
  }

  input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }

  &:focus-within {
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

const CameraCircle = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  background: ${({ theme }) => theme.colors.primarySoft};
  color: ${({ theme }) => theme.colors.primary};
`

const Preview = styled.figure`
  position: relative;
  margin: 0;
  border-radius: ${({ theme }) => theme.radius.lg};
  overflow: hidden;
  background: #000;

  img {
    display: block;
    width: 100%;
    max-height: 420px;
    object-fit: contain;
  }

  figcaption {
    position: absolute;
    right: 8px;
    bottom: 8px;
    padding: 4px 8px;
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.6);
    color: #fff;
    ${({ theme }) => theme.typography.caption}
  }
`

const Tips = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 6px;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textBody};

  li {
    display: flex;
    gap: 6px;
  }

  svg {
    flex-shrink: 0;
    color: ${({ theme }) => theme.status.success.fg};
  }
`

const Actions = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const Retake = styled.label`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 52px;
  border: 1px solid ${({ theme }) => theme.colors.borderStrong};
  border-radius: ${({ theme }) => theme.radius.sm};
  background: #fff;
  ${({ theme }) => theme.typography.cardTitle}
  cursor: pointer;

  input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }

  &:focus-within {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`

const COPY: Record<Direction, { title: string; docs: string }> = {
  IN: { title: '입고 등록', docs: '거래명세서·거래명세표·영수증을' },
  OUT: { title: '출고 등록', docs: '정비일지를' },
}

export function RegisterPage() {
  const { direction } = useParams()
  const [params] = useSearchParams()
  /** 반려된 문서를 다시 찍는 중이면 그 문서 번호 */
  const reshootOf = Number(params.get('reshoot')) || undefined
  const navigate = useNavigate()
  const register = useRegisterDocumentMutation()
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)

  useEffect(() => () => void (previewUrl && URL.revokeObjectURL(previewUrl)), [previewUrl])

  if (direction !== 'IN' && direction !== 'OUT') return <Navigate to="/mechanic" replace />
  const copy = COPY[direction]

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPreparing(true)
    try {
      const resized = await resizeImage(file)
      setPhoto(resized)
      setPreviewUrl(URL.createObjectURL(resized))
    } catch (error) {
      toast(errorMessage(error), 'danger')
    } finally {
      setPreparing(false)
    }
  }

  const submit = async (withPhoto: Blob | null) => {
    try {
      const photoToSend = withPhoto ?? (await samplePhoto(direction))
      const doc = await register.mutateAsync({ direction, photo: photoToSend, reshootOf })
      toast('등록했습니다. AI가 서류를 읽고 있습니다.')
      navigate(`/mechanic/documents/${doc.id}`, { replace: true })
    } catch (error) {
      toast(errorMessage(error), 'danger')
    }
  }

  return (
    <Stack>
      <BackLink to="/mechanic">
        <Icon name="chevronLeft" size={18} />홈
      </BackLink>
      <div>
        <MobileTitle>{reshootOf ? `${copy.title} · 다시 찍기` : copy.title}</MobileTitle>
        <MobileLead>
          {reshootOf ? '서류를 다시 찍어 올려 주세요. 새 문서로 등록됩니다.' : `${copy.docs} 찍어 올려 주세요.`}
        </MobileLead>
      </div>

      {previewUrl ? (
        <Preview>
          <img src={previewUrl} alt={`${copy.title}할 서류 사진`} />
          <figcaption>긴 변 1600px로 줄여서 올립니다</figcaption>
        </Preview>
      ) : (
        <Capture>
          <input type="file" accept="image/*" onChange={onFile} />
          {preparing ? (
            <Spinner $size={32} />
          ) : (
            <CameraCircle>
              <Icon name="camera" size={34} />
            </CameraCircle>
          )}
          <strong>{preparing ? '사진 준비 중…' : '눌러서 촬영'}</strong>
          서류 전체가 화면에 들어오게 찍어 주세요
        </Capture>
      )}

      <Panel>
        <Tips>
          <li>
            <Icon name="check" size={16} />
            밝은 곳에서, 그림자 없이 찍어 주세요.
          </li>
          <li>
            <Icon name="check" size={16} />
            {direction === 'OUT' ? '차량번호와 사용 부품 칸이 보이게 찍어 주세요.' : '품목·수량·단가 칸이 잘리지 않게 찍어 주세요.'}
          </li>
          <li>
            <Icon name="check" size={16} />
            올린 뒤에는 화면을 닫아도 AI 판독이 계속됩니다.
          </li>
        </Tips>
      </Panel>

      <Actions>
        {previewUrl && (
          <Retake>
            <input type="file" accept="image/*" onChange={onFile} />
            <Icon name="camera" size={18} />
            다시 찍기
          </Retake>
        )}
        <Button variant="primary" size="lg" block icon="check" disabled={!photo} loading={register.isPending} onClick={() => submit(photo)}>
          {copy.title}하기
        </Button>
        <Notice>
          <Icon name="image" size={16} />
          <span>
            카메라가 없는 PC에서 시연할 때는{' '}
            <Button size="sm" variant="ghost" onClick={() => submit(null)} disabled={register.isPending}>
              예시 서류로 등록
            </Button>
          </span>
        </Notice>
      </Actions>
    </Stack>
  )
}

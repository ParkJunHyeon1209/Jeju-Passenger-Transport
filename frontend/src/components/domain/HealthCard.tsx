import { useHealthQuery } from '@/api/queries'
import type { HealthView } from '@/api/dto'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { ErrorState, Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { formatDateTime, formatNumber } from '@/lib/format'
import type { StatusTone } from '@/styles/theme'

interface Check {
  name: string
  tone: StatusTone
  status: string
  help: string
}

const checksOf = (h: HealthView): Check[] => [
  {
    name: '데이터베이스',
    tone: h.database ? 'success' : 'danger',
    status: h.database ? '정상' : '연결 안 됨',
    help: '문서·재고·기준 정보를 저장하는 곳입니다.',
  },
  {
    name: '사진 저장소',
    tone: h.photoStorageWritable ? 'success' : 'danger',
    status: h.photoStorageWritable ? '정상' : '저장할 수 없음',
    help: '서류 원본 사진을 저장하는 곳입니다. 저장할 수 없으면 서류를 등록하지 못합니다.',
  },
  {
    name: '판독 모드',
    tone: h.readMode === 'AI' ? 'success' : 'warning',
    status: h.readMode === 'AI' ? 'AI 판독' : '시뮬레이션',
    help: '시뮬레이션이면 사진을 읽지 않고 정해진 결과를 씁니다. 운영 설정에서 바꿉니다.',
  },
  {
    name: 'AI 서버 주소',
    tone: h.aiBaseUrlSet ? 'success' : 'danger',
    status: h.aiBaseUrlSet ? '설정됨' : '비어 있음',
    help: '주소를 넣었는지만 봅니다. 실제 연결은 확인하지 않습니다.',
  },
  {
    name: 'AI API 키',
    tone: h.aiApiKeySet ? 'success' : 'danger',
    status: h.aiApiKeySet ? '설정됨' : '비어 있음',
    help: '키를 넣었는지만 봅니다. 키는 화면에서 볼 수 없고 서버 환경변수로 바꿉니다.',
  },
  {
    name: '판독 중·대기',
    tone: 'neutral',
    status: `${formatNumber(h.readingJobsWaiting)}건`,
    help: '계속 줄지 않으면 AI 서버 연결을 확인하세요.',
  },
  {
    name: '판독 실패',
    tone: h.readingJobsFailed > 0 ? 'warning' : 'neutral',
    status: `${formatNumber(h.readingJobsFailed)}건`,
    help: '지금까지 실패로 끝난 판독 작업 수입니다.',
  },
]

/** 서버 상태 점검(설정 > 서버 상태). 화면을 열 때와 ‘다시 점검’을 누를 때 확인 */
export function HealthCard() {
  const health = useHealthQuery()
  return (
    <Card>
      <CardHeader
        title="점검 결과"
        description={health.data && `${formatDateTime(new Date(health.dataUpdatedAt).toISOString())} 확인`}
        actions={
          <Button size="sm" icon="refresh" loading={health.isFetching} onClick={() => health.refetch()}>
            다시 점검
          </Button>
        }
      />
      <CardBody>
        {health.isPending ? (
          <Loading />
        ) : health.error ? (
          <ErrorState error={health.error} onRetry={() => health.refetch()} />
        ) : (
          <TableWrap>
            <Table>
              <caption className="sr-only">서버 상태</caption>
              <thead>
                <tr>
                  <th scope="col">항목</th>
                  <th scope="col">상태</th>
                  <th scope="col">설명</th>
                </tr>
              </thead>
              <tbody>
                {checksOf(health.data).map((c) => (
                  <tr key={c.name}>
                    <td>
                      <b>{c.name}</b>
                    </td>
                    <td>
                      <Badge tone={c.tone}>{c.status}</Badge>
                    </td>
                    <td className="muted">{c.help}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </CardBody>
    </Card>
  )
}

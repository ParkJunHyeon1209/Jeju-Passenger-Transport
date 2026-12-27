import { Button, DeleteButton, EditButton } from '@/components/ui/Button'
import type { MasterTarget } from './MasterEditDialog'

/* 기준 정보 표가 함께 쓰는 칸 */

/** 사용 여부: 대부분 ‘사용’이라 글자만, ‘중지’는 흐린 글자로 구분 */
export function Active({ active }: { active: boolean }) {
  return active ? <span>사용</span> : <span className="muted">중지</span>
}

/** 줄 끝 수정·삭제(중지된 줄은 복구) 버튼 */
export function RowActions({ target, onEdit, onDelete }: { target: MasterTarget; onEdit: () => void; onDelete: () => void }) {
  return (
    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
      <EditButton size="sm" onClick={onEdit} disabled={!target.row.active} />
      {target.row.active ? (
        <DeleteButton size="sm" onClick={onDelete} />
      ) : (
        <Button size="sm" icon="refresh" onClick={onDelete}>
          복구
        </Button>
      )}
    </div>
  )
}

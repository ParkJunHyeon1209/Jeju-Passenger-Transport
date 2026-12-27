import { useState } from 'react'
import { toast } from '@/components/ui/Toast'
import type { ColumnMatch, FixRow } from '@/lib/importFix'
import type { TableFile } from '@/lib/tableFile'

/** 줄들을 서버에 다시 확인하고 결과를 화면에 반영함. 실패하면 null. edited는 방금 고친 줄 번호 */
export type CheckRows = (
  sent: FixRow[],
  edited?: number,
) => Promise<{ rows: { lineNo: number; error: string | null }[] } | null>

/**
 * 올린 파일을 창 안에서 고치는 동안의 상태(기준 정보·재고 불러오기가 함께 씀).
 * 줄을 빼거나 한 줄을 고칠 때마다 바로 서버에 다시 확인함
 */
export function useImportFix(checkRows: CheckRows) {
  /** 화면에서 고칠 수 있는 줄(기본 양식의 열). 화면에서 읽을 수 없는 파일이면 null */
  const [rows, setRows] = useState<FixRow[] | null>(null)
  /** 뺀 줄. 되돌릴 수 있게 남겨 둠 */
  const [removed, setRemoved] = useState<FixRow[]>([])
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set())
  /** 고치기 창에 열어 둔 줄. 한 번에 하나만 */
  const [editing, setEditing] = useState<FixRow | null>(null)
  /** 열 이름이 양식과 다른 파일. 열을 맞춘 뒤 확인함 */
  const [unmatched, setUnmatched] = useState<{ table: TableFile; match: ColumnMatch } | null>(null)

  /** 새로 올린 파일의 줄로 바꾸고 고치던 것을 모두 지움 */
  const load = (next: FixRow[] | null) => {
    setRows(next)
    setRemoved([])
    setSelected(new Set())
    setEditing(null)
    setUnmatched(null)
  }

  const check = async (sent: FixRow[], edited?: number) => {
    const result = await checkRows(sent, edited)
    if (result) {
      setRows(sent)
      setUnmatched(null)
    }
    return result
  }

  const remove = async (lineNos: number[]) => {
    if (!rows) return
    const gone = new Set(lineNos)
    const rest = rows.filter((r) => !gone.has(r.lineNo))
    if (rest.length === 0) return toast('모든 줄을 뺄 수는 없습니다. 다른 파일을 골라 주세요.', 'danger')
    if (!(await check(rest))) return
    setRemoved((all) => [...all, ...rows.filter((r) => gone.has(r.lineNo))])
    setSelected(new Set())
    setEditing((e) => (e && gone.has(e.lineNo) ? null : e))
  }

  const restore = async () => {
    if (rows && (await check([...rows, ...removed].sort((a, b) => a.lineNo - b.lineNo)))) setRemoved([])
  }

  /** 고친 줄에 아직 오류가 있으면 고치기 창을 열어 둠 */
  const save = async (cells: FixRow['cells']) => {
    if (!rows || !editing) return
    const { lineNo } = editing
    const result = await check(rows.map((r) => (r.lineNo === lineNo ? { lineNo, cells } : r)), lineNo)
    if (result && !result.rows.find((r) => r.lineNo === lineNo)?.error) setEditing(null)
  }

  const select = (lineNos: number[], on: boolean) =>
    setSelected((all) => {
      const next = new Set(all)
      lineNos.forEach((n) => (on ? next.add(n) : next.delete(n)))
      return next
    })

  /** cells는 파일의 값 대신 처음에 채워 둘 값 */
  const edit = (lineNo: number, cells?: FixRow['cells']) => {
    const row = rows?.find((r) => r.lineNo === lineNo)
    if (row) setEditing({ lineNo, cells: { ...row.cells, ...cells } })
  }

  return {
    rows,
    removed,
    selected,
    editing,
    unmatched,
    setUnmatched,
    load,
    check,
    remove,
    restore,
    save,
    select,
    edit,
    cancel: () => setEditing(null),
  }
}

import styled from '@emotion/styled'
import { useState } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { errorMessage } from '@/components/ui/States'
import { toast } from '@/components/ui/Toast'
import { formatNumber } from '@/lib/format'
import { keepSheet, listSheets, type SheetInfo } from '@/lib/tableFile'

const List = styled.ul`
  margin: 12px 0 8px;
  padding: 0;
  list-style: none;
  max-height: 420px;
  overflow: auto;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: 12px;

  li + li {
    border-top: 1px solid ${({ theme }) => theme.colors.border};
  }

  button {
    display: block;
    width: 100%;
    padding: 12px 16px;
    border: 0;
    background: none;
    text-align: left;
    cursor: pointer;
    ${({ theme }) => theme.typography.body}
    color: ${({ theme }) => theme.colors.text};
  }

  button:hover {
    background: ${({ theme }) => theme.colors.surface};
  }

  button:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.text};
    outline-offset: -2px;
  }

  small {
    display: block;
    margin-top: 2px;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

const Name = styled.span`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`

const COLUMNS_SHOWN = 6

export const SHEET_HINT = '엑셀(.xlsx)에 시트가 여러 개면 읽을 시트를 물어봅니다.'

interface Source {
  file: File
  sheets: SheetInfo[]
}

/**
 * 엑셀에 시트가 여러 개면 읽을 시트를 묻고, 고른 시트만 있는 파일을 돌려줌. 고를 것이 없으면 올린 파일 그대로.
 * fits는 열 이름이 양식과 맞는 시트인지(맞는 시트에 표시함)
 */
export function useSheetPick(fits: (columns: string[]) => boolean) {
  const [asking, setAsking] = useState<(Source & { answer: (sheet: SheetInfo | null) => void }) | null>(null)
  /** 지금 읽은 시트. 다시 고를 수 있게 올린 파일을 함께 둠 */
  const [current, setCurrent] = useState<(Source & { name: string }) | null>(null)
  const [reading, setReading] = useState(false)

  const choose = async ({ file, sheets }: Source) => {
    const sheet =
      sheets.length === 1
        ? sheets[0]
        : await new Promise<SheetInfo | null>((answer) => setAsking({ file, sheets, answer }))
    setAsking(null)
    if (!sheet) return null
    try {
      const only = await keepSheet(file, sheet.index)
      setCurrent({ file, sheets, name: sheet.name })
      return only
    } catch (e) {
      toast(errorMessage(e), 'danger')
      return null
    }
  }

  /** 닫으면 null */
  const pick = async (file: File): Promise<File | null> => {
    setReading(true)
    // 읽지 못하는 파일은 그대로 보내 서버가 까닭을 알리게 함
    const sheets = await listSheets(file).catch(() => [])
    setReading(false)
    if (sheets.length > 1 || sheets[0]?.index > 0) return choose({ file, sheets })
    setCurrent(null)
    return file
  }

  // 양식과 맞는 시트를 위에 모음
  const shown = asking?.sheets.map((sheet) => ({ ...sheet, fit: fits(sheet.columns) })).sort((a, b) => Number(b.fit) - Number(a.fit))

  const dialog = asking && shown && (
    <Dialog
      open
      title="읽을 시트 고르기"
      onClose={() => asking.answer(null)}
      footer={
        <Button variant="ghost" onClick={() => asking.answer(null)}>
          닫기
        </Button>
      }
    >
      <b>{asking.file.name}</b>에 시트가 {asking.sheets.length}개 있습니다. 가져올 시트 하나를 골라 주세요.
      <List>
        {shown.map((sheet) => (
          <li key={sheet.index}>
            <button type="button" onClick={() => asking.answer(sheet)}>
              <Name>
                <b>{sheet.name}</b> {formatNumber(sheet.rowCount)}줄
                {sheet.fit && <Badge tone="success">양식과 맞음</Badge>}
              </Name>
              <small>
                {sheet.columns.filter(Boolean).slice(0, COLUMNS_SHOWN).join(', ')}
                {sheet.columns.filter(Boolean).length > COLUMNS_SHOWN && ' …'}
              </small>
            </button>
          </li>
        ))}
      </List>
    </Dialog>
  )

  return {
    pick,
    reading,
    dialog,
    /** 읽은 시트 이름. 시트가 하나뿐인 파일이면 null */
    name: current?.name ?? null,
    /** 다른 시트를 고를 수 있으면 다시 묻는 함수 */
    again: current && current.sheets.length > 1 ? () => choose(current) : null,
  }
}

const Note = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
`

interface SheetNoteProps {
  sheet: ReturnType<typeof useSheetPick>
  disabled: boolean
  onPick: (file: File) => void
}

/** 읽은 ‘○○’ 시트와 다시 고르기 버튼 */
export function SheetNote({ sheet, disabled, onPick }: SheetNoteProps) {
  const { name, again } = sheet
  if (name == null) return null
  return (
    <Note>
      ‘{name}’ 시트
      {again && (
        <Button
          size="sm"
          variant="ghost"
          disabled={disabled}
          onClick={async () => {
            const file = await again()
            if (file) onPick(file)
          }}
        >
          다른 시트 고르기
        </Button>
      )}
    </Note>
  )
}

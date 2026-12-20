import styled from '@emotion/styled'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useCreateUserMutation, useUpdateSettingMutation } from '@/api/queries'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Dropdown } from '@/components/ui/Dropdown'
import { Checkbox, Input, Label, Textarea } from '@/components/ui/Field'
import { errorMessage } from '@/components/ui/States'
import { toast } from '@/components/ui/Toast'
import { isLongSetting, SHIFT_LABEL, type Role, type SettingItem, type ShiftType } from '@/types/domain'

const Form = styled.form`
  display: grid;
  gap: 14px;
  padding-bottom: 8px;
  color: ${({ theme }) => theme.colors.text};
`

const Grid2 = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
`

const Hint = styled.p`
  margin: 0;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textBody};
  overflow-wrap: anywhere;
`

const Mono = styled(Textarea)`
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  ${({ theme }) => theme.typography.caption}
  line-height: 1.55;
`

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Label>
      {label}
      {children}
    </Label>
  )
}

const prevent = (fn: () => void) => (e: FormEvent) => {
  e.preventDefault()
  fn()
}

const ROLE_LABEL: Record<Role, string> = { MECHANIC: '정비원', ADMIN: '관리팀' }
const ROLES: Role[] = ['MECHANIC', 'ADMIN']
const SHIFTS: ShiftType[] = ['DAY', 'NIGHT']

/** A-14 사용자 등록. 등록한 이메일로만 로그인할 수 있음 */
export function UserCreateDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateUserMutation()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('MECHANIC')
  const [shift, setShift] = useState<ShiftType>('DAY')
  const [serverAdmin, setServerAdmin] = useState(false)

  const submit = () => {
    const n = name.trim()
    const e = email.trim()
    if (!n) return toast('이름을 입력해 주세요.', 'danger')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return toast('이메일 형식이 올바르지 않습니다.', 'danger')
    const isAdmin = role === 'ADMIN'
    create.mutate(
      { name: n, email: e, role, shiftType: isAdmin ? null : shift, serverAdmin: isAdmin && serverAdmin },
      {
        onSuccess: () => {
          toast(`${n} 님을 등록했습니다.`, 'success')
          onClose()
        },
        onError: (err) => toast(errorMessage(err), 'danger'),
      },
    )
  }

  return (
    <Dialog
      open
      title="사용자 추가"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" type="submit" form="user-create" loading={create.isPending}>
            추가
          </Button>
        </>
      }
    >
      <Form id="user-create" onSubmit={prevent(submit)}>
        <Grid2>
          <Field label="이름">
            <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          </Field>
          <Field label="역할">
            <Dropdown
              block
              value={role}
              aria-label="역할"
              options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
              onChange={setRole}
            />
          </Field>
        </Grid2>
        <Field label="이메일">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" required />
        </Field>
        {role === 'MECHANIC' ? (
          <Field label="근무">
            <Dropdown
              block
              value={shift}
              aria-label="근무"
              options={SHIFTS.map((s) => ({ value: s, label: SHIFT_LABEL[s] }))}
              onChange={setShift}
            />
          </Field>
        ) : (
          <Checkbox>
            <input type="checkbox" checked={serverAdmin} onChange={(e) => setServerAdmin(e.target.checked)} />
            서버 관리 담당 (AI 연결 설정을 바꿀 수 있음)
          </Checkbox>
        )}
        <Hint>
          등록한 이메일로만 로그인할 수 있습니다. 처음 로그인할 때 쓸 임시 비밀번호는 등록 뒤 따로 발급해 본인에게 직접
          알려 주세요.
        </Hint>
      </Form>
    </Dialog>
  )
}

const MODES = ['SIMULATION', 'AI'] as const
const MODE_LABEL: Record<(typeof MODES)[number], string> = { SIMULATION: '시뮬레이션 (SIMULATION)', AI: 'AI' }

/** 값 형식마다 먼저 걸러 보는 검사. 서버가 다시 검사하므로 여기서는 흔한 실수만 막음 */
function checkValue(type: string, value: string): string | null {
  if (!value) return null
  switch (type) {
    case 'INT':
      return /^\d+$/.test(value) ? null : '0 이상의 정수로 입력해 주세요.'
    case 'TIME':
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? null : '시각은 HH:MM 형식으로 입력해 주세요(예: 04:30).'
    case 'URL':
      return /^https?:\/\//.test(value) ? null : 'http:// 또는 https:// 로 시작하는 주소를 입력해 주세요.'
    case 'JSON':
      try {
        JSON.parse(value)
        return null
      } catch {
        return 'JSON 형식이 올바르지 않습니다. 따옴표와 괄호를 확인해 주세요.'
      }
    default:
      return null
  }
}

/** JSON이면 들여쓰기해서 고치기 쉽게 */
const editable = (s: SettingItem) => {
  if (s.type !== 'JSON') return s.value
  try {
    return JSON.stringify(JSON.parse(s.value), null, 2)
  } catch {
    return s.value
  }
}

/** A-15 설정값 하나 바꾸기. 바꾼 값은 수정이력에 남음 */
export function SettingEditDialog({ setting, onClose }: { setting: SettingItem; onClose: () => void }) {
  const update = useUpdateSettingMutation()
  const [value, setValue] = useState(() => editable(setting))
  const long = isLongSetting(setting)

  const submit = () => {
    const raw = value.trim()
    const problem = checkValue(setting.type, raw)
    if (problem) return toast(problem, 'danger')
    // JSON은 한 줄로 줄여 저장(서버 기본값과 같은 모양)
    const next = setting.type === 'JSON' && raw ? JSON.stringify(JSON.parse(raw)) : raw
    update.mutate(
      { key: setting.key, value: next },
      {
        onSuccess: () => {
          toast('설정을 바꿨습니다.', 'success')
          onClose()
        },
        onError: (err) => toast(errorMessage(err), 'danger'),
      },
    )
  }

  const input = (() => {
    switch (setting.type) {
      case 'MODE':
        return (
          <Dropdown
            block
            value={value.toUpperCase() as (typeof MODES)[number]}
            aria-label="값"
            options={MODES.map((m) => ({ value: m, label: MODE_LABEL[m] }))}
            onChange={setValue}
          />
        )
      case 'INT':
        return <Input type="number" min={0} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
      case 'TIME':
        return <Input type="time" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
      case 'DATE':
        return <Input type="date" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
      case 'JSON':
        return <Mono rows={14} value={value} onChange={(e) => setValue(e.target.value)} spellCheck={false} autoFocus />
      case 'TEXT':
        return <Textarea rows={12} value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
      default:
        return <Input value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
    }
  })()

  return (
    <Dialog
      open
      wide={long}
      title="설정 수정"
      onClose={onClose}
      footer={
        <>
          <Button
            variant="ghost"
            onClick={() => setValue(editable({ ...setting, value: setting.defaultValue }))}
            style={{ marginRight: 'auto' }}
          >
            기본값으로
          </Button>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" type="submit" form="setting-edit" loading={update.isPending}>
            저장
          </Button>
        </>
      }
    >
      <Form id="setting-edit" onSubmit={prevent(submit)}>
        <div>
          <b>{setting.label}</b>
          <Hint className="code">{setting.key}</Hint>
        </div>
        <Field label="값">{input}</Field>
        {setting.type === 'LIST' && <Hint>여러 개는 쉼표(,)로 구분합니다.</Hint>}
        {!long && <Hint>기본값: {setting.defaultValue || '(비어 있음)'}</Hint>}
        <Hint>바꾼 값은 수정이력에 남습니다.</Hint>
      </Form>
    </Dialog>
  )
}

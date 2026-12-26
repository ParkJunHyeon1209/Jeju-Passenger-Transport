import styled from '@emotion/styled'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useCreateUserMutation, useUpdateSettingMutation, useUpdateUserMutation } from '@/api/queries'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Dropdown } from '@/components/ui/Dropdown'
import { Checkbox, CheckInput, Input, Label, Textarea } from '@/components/ui/Field'
import { PasswordInput } from '@/components/ui/PasswordInput'
import { errorMessage } from '@/components/ui/States'
import { toast } from '@/components/ui/Toast'
import { useAuthStore } from '@/stores/useAuthStore'
import {
  isLongSetting,
  ROLE_LABEL,
  SHIFT_LABEL,
  type Role,
  type SettingItem,
  type ShiftType,
  type UserAccount,
} from '@/types/domain'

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

/** 서버 관리자는 로그인할 수 있는 사람에게만 넘길 수 있어, 새 계정에서는 고를 수 없음 */
const ROLES: Role[] = ['MECHANIC', 'ADMIN']
const SHIFTS: ShiftType[] = ['DAY', 'NIGHT']

/** A-14 사용자 추가·수정. user가 있으면 수정. 등록한 이메일로만 로그인할 수 있음 */
export function UserFormDialog({ user, onClose }: { user?: UserAccount; onClose: () => void }) {
  const create = useCreateUserMutation()
  const update = useUpdateUserMutation()
  const myId = useAuthStore((s) => s.user?.id)
  // 자기 역할·비밀번호는 여기서 바꿀 수 없음(서버도 막음)
  const self = user !== undefined && user.id === myId
  const [name, setName] = useState(user?.name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [role, setRole] = useState<Role>(user?.role ?? 'MECHANIC')
  const [shift, setShift] = useState<ShiftType>(user?.shiftType ?? 'DAY')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)

  const submit = () => {
    const n = name.trim()
    const e = email.trim()
    if (!n) return toast('이름을 입력해 주세요.', 'danger')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return toast('이메일 형식이 올바르지 않습니다.', 'danger')
    if (!user && !password) return toast('비밀번호를 입력해 주세요.', 'danger')
    const body = { name: n, email: e, role, shiftType: role === 'MECHANIC' ? shift : null, password }
    const options = {
      onSuccess: () => {
        toast(user ? `${n} 님의 정보를 고쳤습니다.` : `${n} 님을 등록했습니다.`, 'success')
        onClose()
      },
      onError: (err: unknown) => toast(errorMessage(err), 'danger'),
    }
    if (user) update.mutate({ id: user.id, ...body }, options)
    else create.mutate(body, options)
  }

  return (
    <Dialog
      open
      title={user ? '사용자 수정' : '사용자 추가'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" type="submit" form="user-form" loading={create.isPending || update.isPending}>
            {user ? '저장' : '추가'}
          </Button>
        </>
      }
    >
      <Form id="user-form" onSubmit={prevent(submit)} autoComplete="off">
        <Grid2>
          <Field label="이름">
            <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
          </Field>
          <Field label="역할">
            <Dropdown
              block
              value={role}
              aria-label="역할"
              disabled={self}
              options={(self ? [role] : ROLES).map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
              onChange={setRole}
            />
          </Field>
        </Grid2>
        <Field label="이메일">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" required />
        </Field>
        {role === 'MECHANIC' && (
          <Field label="근무">
            <Dropdown
              block
              value={shift}
              aria-label="근무"
              options={SHIFTS.map((s) => ({ value: s, label: SHIFT_LABEL[s] }))}
              onChange={setShift}
            />
          </Field>
        )}
        {!self && (
          <>
            <Field label={user ? '새 비밀번호' : '비밀번호'}>
              <PasswordInput
                name="jeju-user-secret"
                visible={visible}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={user && '바꿀 때만 입력'}
                required={!user}
              />
            </Field>
            <Checkbox>
              <CheckInput type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
              비밀번호 보기
            </Checkbox>
            <Hint>
              8자 이상이고 글자를 섞어야 합니다. 이메일 아이디는 넣을 수 없습니다.{' '}
              {user
                ? '비밀번호를 바꾸면 로그인되어 있던 기기에서 로그아웃되고 잠금도 풀립니다.'
                : '이 이메일과 비밀번호로 바로 로그인할 수 있으니 본인에게 직접 알려 주세요.'}
            </Hint>
          </>
        )}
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
          {setting.description && <Hint>{setting.description}</Hint>}
        </div>
        <Field label="값">{input}</Field>
        {setting.type === 'LIST' && <Hint>여러 개는 쉼표(,)로 구분합니다.</Hint>}
        {!long && <Hint>기본값: {setting.defaultValue || '(비어 있음)'}</Hint>}
        <Hint>바꾼 값은 수정이력에 남습니다.</Hint>
      </Form>
    </Dialog>
  )
}

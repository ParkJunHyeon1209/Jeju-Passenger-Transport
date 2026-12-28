import styled from '@emotion/styled'
import { useState, type ComponentProps, type FormEvent, type ReactNode } from 'react'
import { ApiError } from '@/api/client'
import {
  useChangeMyPasswordMutation,
  useCreateUserMutation,
  useUpdateSettingMutation,
  useUpdateUserMutation,
} from '@/api/queries'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Dropdown } from '@/components/ui/Dropdown'
import { Input, Label, Textarea } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { PasswordInput } from '@/components/ui/PasswordInput'
import { errorMessage } from '@/components/ui/States'
import { toast } from '@/components/ui/Toast'
import { passwordProblems } from '@/lib/passwordPolicy'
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

const FieldBox = styled.div`
  display: grid;
  gap: 6px;
`

const ErrorText = styled.p`
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.status.danger.fg};

  svg {
    flex-shrink: 0;
  }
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
  // 자기 역할·비밀번호는 여기서 바꿀 수 없음(서버도 막음). 비밀번호는 MyPasswordDialog에서 바꿈
  const self = user !== undefined && user.id === myId
  const [name, setName] = useState(user?.name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [role, setRole] = useState<Role>(user?.role ?? 'MECHANIC')
  const [shift, setShift] = useState<ShiftType>(user?.shiftType ?? 'DAY')
  const [password, setPassword] = useState('')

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
                aria-label={user ? '새 비밀번호' : '비밀번호'}
                value={password}
                onChange={setPassword}
                placeholder={user && '바꿀 때만 입력'}
                required={!user}
              />
            </Field>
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

type SecretField = 'current' | 'next' | 'confirm'

/** 서버 오류를 어느 칸 아래에 보일지. 여기 없는 오류(잠김, 연결 끊김 등)는 맨 아래에 보임 */
const SECRET_ERROR_FIELD: Record<string, SecretField> = {
  LOGIN_FAILED: 'current',
  PASSWORD_WEAK: 'next',
  PASSWORD_SAME: 'next',
}

type SecretErrors = Partial<Record<SecretField | 'form', string[]>>

function ErrorList({ id, errors }: { id?: string; errors: string[] }) {
  return (
    <FieldBox id={id} role="alert">
      {errors.map((message) => (
        <ErrorText key={message}>
          <Icon name="alertCircle" size={16} />
          {message}
        </ErrorText>
      ))}
    </FieldBox>
  )
}

/** 비밀번호 칸 하나와 그 아래 오류(여러 개면 모두) */
function SecretInput({
  id,
  label,
  errors,
  ...props
}: { id: string; label: string; errors?: string[] } & Pick<
  ComponentProps<typeof PasswordInput>,
  'value' | 'onChange' | 'autoFocus'
>) {
  return (
    <FieldBox>
      <Field label={label}>
        <PasswordInput
          name={id}
          aria-label={label}
          aria-required
          aria-invalid={errors !== undefined}
          aria-describedby={errors && `${id}-error`}
          {...props}
        />
      </Field>
      {errors && <ErrorList id={`${id}-error`} errors={errors} />}
    </FieldBox>
  )
}

/** 내 비밀번호 변경. 켜 둔 화면을 남이 만져 바꾸지 못하게 지금 비밀번호도 확인함. 어긋난 조건은 모두 해당 칸 아래에 보임 */
export function MyPasswordDialog({ onClose }: { onClose: () => void }) {
  const change = useChangeMyPasswordMutation()
  const [values, setValues] = useState<Record<SecretField, string>>({ current: '', next: '', confirm: '' })
  const [errors, setErrors] = useState<SecretErrors>({})
  const email = useAuthStore((s) => s.user?.email ?? '')

  const field = (name: SecretField) => ({
    value: values[name],
    onChange: (value: string) => {
      setValues((v) => ({ ...v, [name]: value }))
      // 새 비밀번호를 고치면 확인 칸의 "서로 다릅니다"도 다시 봐야 함
      setErrors((e) => ({ ...e, form: undefined, [name]: undefined, ...(name === 'next' && { confirm: undefined }) }))
    },
    errors: errors[name],
  })

  const submit = () => {
    const { current, next, confirm } = values
    const nextErrors = next ? passwordProblems(next, email) : ['새 비밀번호를 입력해 주세요.']
    if (next && next === current) nextErrors.push('지금과 다른 비밀번호로 정해 주세요.')
    const found: SecretErrors = {}
    // 서버가 틀렸다고 한 값을 고치지 않았으면 그대로 둠. 다시 보내면 틀린 횟수만 늘어 계정이 잠김
    if (!current) found.current = ['지금 비밀번호를 입력해 주세요.']
    else if (errors.current) found.current = errors.current
    if (nextErrors.length) found.next = nextErrors
    if (!confirm) found.confirm = ['새 비밀번호를 한 번 더 입력해 주세요.']
    else if (next !== confirm) found.confirm = ['새 비밀번호와 확인이 서로 다릅니다.']
    setErrors(found)
    if (found.current) return

    // 새 비밀번호에 문제가 있어도 지금 비밀번호가 맞는지는 서버에 물어 함께 보여 줌.
    // 이때는 새 비밀번호 자리에 지금 비밀번호를 보냄: 맞더라도 서버가 항상 거절(PASSWORD_SAME·WEAK)해 바뀌지 않음
    const checkOnly = Boolean(found.next || found.confirm)
    change.mutate(
      { currentPassword: current, newPassword: checkOnly ? current : next },
      {
        onSuccess: () => {
          toast('비밀번호가 변경되었습니다.', 'success')
          onClose()
        },
        onError: (err) => {
          const name = (err instanceof ApiError && err.code && SECRET_ERROR_FIELD[err.code]) || 'form'
          if (checkOnly && name === 'next') return
          setErrors((e) => ({ ...e, [name]: [errorMessage(err)] }))
        },
      },
    )
  }

  return (
    <Dialog
      open
      title="비밀번호 변경"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" type="submit" form="my-password-form" loading={change.isPending}>
            변경
          </Button>
        </>
      }
    >
      <Form id="my-password-form" onSubmit={prevent(submit)} autoComplete="off">
        <SecretInput id="jeju-current-secret" label="지금 비밀번호" {...field('current')} autoFocus />
        <SecretInput id="jeju-new-secret" label="새 비밀번호" {...field('next')} />
        <SecretInput id="jeju-confirm-secret" label="새 비밀번호 확인" {...field('confirm')} />
        {errors.form && <ErrorList errors={errors.form} />}
        <Hint>
          8자 이상이고 글자를 섞어야 합니다. 이메일 아이디는 넣을 수 없습니다. 비밀번호를 바꾸면 이 기기만 로그인이
          이어지고 다른 기기에서는 로그아웃됩니다.
        </Hint>
        <Hint>
          지금 비밀번호를 여러 번 틀리면 계정이 잠깁니다. 서버 관리자 계정이 잠기면 화면에서 풀 수 없으니 주의해 주세요.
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

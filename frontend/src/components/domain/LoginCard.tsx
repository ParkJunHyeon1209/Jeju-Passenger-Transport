import styled from "@emotion/styled";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { errorMessage } from "@/components/ui/States";
import { NO_PASSWORD_MANAGER, PasswordInput } from "@/components/ui/PasswordInput";
import { useFirstPasswordMutation, type LoginResult } from "@/api/queries";
import type { LoginStep } from "@/api/dto";
import { DEMO_ACCOUNTS, useSession } from "@/hooks/useSession";
import { useAuthStore } from "@/stores/useAuthStore";

const Panel = styled.form`
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  max-width: 400px;
  padding: 32px;
  border-radius: 16px;
  background: #fff;
  border: 1px solid ${({ theme }) => theme.colors.border};
  box-shadow: ${({ theme }) => theme.shadow.card};

  h1 {
    margin: 0;
    ${({ theme }) => theme.typography.pageTitle}
  }

  p {
    margin: 0;
    ${({ theme }) => theme.typography.body}
    color: ${({ theme }) => theme.colors.textBody};
  }
`;

const ErrorText = styled.p`
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 12px;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.status.danger.bg};
  color: ${({ theme }) => theme.status.danger.fg} !important;
`;

/** 쓰는 중에 로그인이 끝난 까닭 */
const Notice = styled(ErrorText)`
  background: ${({ theme }) => theme.status.warning.bg};
  color: ${({ theme }) => theme.status.warning.fg} !important;
  /* 문구에 넣은 줄바꿈을 그대로 보여 줌 */
  white-space: pre-line;
`;

const Demo = styled.div`
  padding-top: 16px;
  border-top: 1px dashed ${({ theme }) => theme.colors.border};

  strong {
    display: block;
    margin-bottom: 8px;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
  }

  div {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
`;

interface LoginCardProps {
  /** 로그인 뒤 돌아갈 주소(보호된 화면에서 넘어온 경우) */
  next?: string;
}

/**
 * 로그인 카드. 이메일·비밀번호 → (임시 비밀번호였으면) 새 비밀번호 순서로
 * 같은 카드 안에서 이어서 진행함. 첫 화면에 있음.
 */
export function LoginCard({ next = "" }: LoginCardProps) {
  const { signIn, finish, signingIn } = useSession();
  const firstPassword = useFirstPasswordMutation();
  const expired = useAuthStore((s) => s.expired);
  const [step, setStep] = useState<LoginStep | "LOGIN">("LOGIN");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  /** 서버 응답의 next에 따라 다음 단계로 */
  const proceed = (result: LoginResult) => {
    if (result.next === "DONE" && result.user)
      finish(result.user, next || undefined);
    else setStep(result.next);
  };

  const run = (action: () => Promise<void>) => async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const submitLogin = run(async () => {
    // signIn은 DONE이면 바로 이동함. 다음 단계가 있으면 이어서 진행
    const result = await signIn(email, password, next || undefined);
    if (result.next !== "DONE") proceed(result);
  });
  const submitPassword = run(async () =>
    proceed(await firstPassword.mutateAsync(newPassword)),
  );
  const errorBox = error && (
    <ErrorText role="alert">
      <Icon name="alertCircle" size={16} />
      {error}
    </ErrorText>
  );

  if (step === "PASSWORD_CHANGE") {
    return (
      <Panel
        onSubmit={submitPassword}
        noValidate
        autoComplete="off"
      >
        <div>
          <h1>새 비밀번호 정하기</h1>
          <p>
            임시 비밀번호로 들어왔습니다. 앞으로 쓸 비밀번호를 정해 주세요.
          </p>
        </div>
        <Label>
          새 비밀번호
          <PasswordInput
            name="jeju-new-secret"
            aria-label="새 비밀번호"
            value={newPassword}
            onChange={setNewPassword}
            autoFocus
          />
        </Label>
        {errorBox}
        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          loading={firstPassword.isPending}
          disabled={!newPassword}
        >
          비밀번호 저장
        </Button>
      </Panel>
    );
  }

  return (
    <Panel
      onSubmit={submitLogin}
      noValidate
      autoComplete="off"
    >
      <div>
        <h1>로그인</h1>
        <p>서버 관리자가 등록한 이메일로만 로그인할 수 있습니다.</p>
      </div>

      {expired && !error && (
        <Notice role="alert">
          <Icon name="alertCircle" size={16} />
          {expired}
        </Notice>
      )}

      <Label>
        이메일
        <Input
          type="text"
          inputMode="email"
          name="jeju-login-id"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          {...NO_PASSWORD_MANAGER}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com"
          aria-invalid={Boolean(error)}
          required
        />
      </Label>
      <Label>
        비밀번호
        <PasswordInput
          name="jeju-login-secret"
          aria-label="비밀번호"
          value={password}
          onChange={setPassword}
        />
      </Label>

      {errorBox}

      <Button
        type="submit"
        variant="primary"
        size="lg"
        block
        loading={signingIn}
        disabled={!email}
      >
        로그인
      </Button>

      <Demo>
        <strong>시연용 계정(가상)</strong>
        <div>
          {Object.values(DEMO_ACCOUNTS).map((account) => (
            <Button
              key={account.email}
              size="sm"
              onClick={() => setEmail(account.email)}
            >
              {account.label}
            </Button>
          ))}
        </div>
      </Demo>
    </Panel>
  );
}

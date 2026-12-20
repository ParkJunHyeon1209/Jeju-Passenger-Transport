import styled from "@emotion/styled";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { errorMessage } from "@/components/ui/States";
import {
  useFirstPasswordMutation,
  useOtpConfirmMutation,
  useOtpSetupMutation,
  useOtpVerifyMutation,
  type LoginResult,
} from "@/api/queries";
import type { OtpSetup } from "@/api/dto";
import { DEMO_ACCOUNTS, useSession } from "@/hooks/useSession";
import type { User } from "@/types/domain";

const Wrap = styled.div`
  display: flex;
  justify-content: center;
  padding: 64px 16px;
`;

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

/**
 * 브라우저 비밀번호 관리자의 저장 계정 목록·"강력한 비밀번호 추천"이 뜨지 않게 함.
 * 크롬은 type="password" 칸이 있으면 autocomplete 값과 상관없이 목록을 띄우므로,
 * 비밀번호 칸을 text로 두고 글자만 CSS로 가림. 아래 data 속성은 1Password·LastPass·Bitwarden 등 확장 프로그램용.
 */
const NO_PASSWORD_MANAGER = {
  "data-1p-ignore": true,
  "data-lpignore": "true",
  "data-bwignore": true,
  "data-form-type": "other",
} as const;

const MaskedInput = styled(Input)`
  -webkit-text-security: disc;
  text-security: disc;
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

const Note = styled.p`
  font-size: ${({ theme }) => theme.typeScale.caption.size}px !important;
  color: ${({ theme }) => theme.colors.textMuted} !important;
`;

const Codes = styled.ol`
  margin: 0;
  padding: 12px 12px 12px 32px;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.colors.surface};
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  ${({ theme }) => theme.typography.body}
  columns: 2;
`;

const Secret = styled.code`
  display: block;
  padding: 10px 12px;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.colors.surface};
  ${({ theme }) => theme.typography.body}
  word-break: break-all;
`;

/** 서버가 요구하는 로그인 다음 단계(백엔드 LoginStep) + 복구 코드 안내 */
type Step =
  | "LOGIN"
  | "PASSWORD_CHANGE"
  | "OTP_SETUP"
  | "OTP"
  | "RECOVERY_CODES";

export function LoginPage() {
  const [params] = useSearchParams();
  const { signIn, finish, signingIn } = useSession();
  const firstPassword = useFirstPasswordMutation();
  const otpSetup = useOtpSetupMutation();
  const otpConfirm = useOtpConfirmMutation();
  const otpVerify = useOtpVerifyMutation();
  const [step, setStep] = useState<Step>("LOGIN");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<OtpSetup | null>(null);
  const [recovery, setRecovery] = useState<{
    codes: string[];
    user: User;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const next = params.get("next") ?? "";
  const team = next.startsWith("/mechanic")
    ? "정비팀"
    : next.startsWith("/admin")
      ? "관리팀"
      : null;

  /** 서버 응답의 next에 따라 다음 단계로 */
  const proceed = async (result: LoginResult) => {
    setCode("");
    if (result.next === "DONE" && result.user) {
      if (result.recoveryCodes.length > 0) {
        setRecovery({ codes: result.recoveryCodes, user: result.user });
        setStep("RECOVERY_CODES");
      } else {
        finish(result.user, next || undefined);
      }
      return;
    }
    if (result.next === "OTP_SETUP") setSetup(await otpSetup.mutateAsync());
    setStep(result.next as Step);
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
    if (result.next !== "DONE" || result.recoveryCodes.length > 0)
      await proceed(result);
  });
  const submitPassword = run(async () =>
    proceed(await firstPassword.mutateAsync(newPassword)),
  );
  const submitOtpSetup = run(async () =>
    proceed(await otpConfirm.mutateAsync(code.trim())),
  );
  const submitOtp = run(async () =>
    proceed(await otpVerify.mutateAsync(code.trim())),
  );

  const errorBox = error && (
    <ErrorText role="alert">
      <Icon name="alertCircle" size={16} />
      {error}
    </ErrorText>
  );

  const codeInput = (
    <Label>
      인증 앱의 6자리 코드
      <Input
        type="text"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        aria-invalid={Boolean(error)}
        autoFocus
      />
    </Label>
  );

  if (step === "PASSWORD_CHANGE") {
    return (
      <Wrap>
        <Panel onSubmit={submitPassword} noValidate autoComplete="off">
          <div>
            <h1>새 비밀번호 정하기</h1>
            <p>
              처음 로그인했거나 임시 비밀번호로 들어왔습니다. 앞으로 쓸
              비밀번호를 정해 주세요.
            </p>
          </div>
          <Label>
            새 비밀번호
            <MaskedInput
              type="text"
              name="jeju-new-secret"
              autoComplete="off"
              {...NO_PASSWORD_MANAGER}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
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
      </Wrap>
    );
  }

  if (step === "OTP_SETUP") {
    return (
      <Wrap>
        <Panel onSubmit={submitOtpSetup} noValidate autoComplete="off">
          <div>
            <h1>인증 앱 등록</h1>
            <p>
              관리팀은 인증 앱(Google Authenticator 등)으로 한 번 더 확인합니다.
              앱에서 ‘설정 키 입력’으로 아래 키를 등록한 뒤, 앱에 나온 코드를
              넣어 주세요.
            </p>
          </div>
          {setup && <Secret aria-label="설정 키">{setup.secret}</Secret>}
          {codeInput}
          {errorBox}
          <Button
            type="submit"
            variant="primary"
            size="lg"
            block
            loading={otpConfirm.isPending}
            disabled={code.length !== 6}
          >
            등록하고 로그인
          </Button>
        </Panel>
      </Wrap>
    );
  }

  if (step === "OTP") {
    return (
      <Wrap>
        <Panel onSubmit={submitOtp} noValidate autoComplete="off">
          <div>
            <h1>인증 코드 확인</h1>
            <p>인증 앱에 나온 6자리 코드를 넣어 주세요.</p>
          </div>
          {codeInput}
          {errorBox}
          <Button
            type="submit"
            variant="primary"
            size="lg"
            block
            loading={otpVerify.isPending}
            disabled={code.length !== 6}
          >
            확인
          </Button>
        </Panel>
      </Wrap>
    );
  }

  if (step === "RECOVERY_CODES" && recovery) {
    return (
      <Wrap>
        <Panel
          onSubmit={(e) => {
            e.preventDefault();
            finish(recovery.user, next || undefined);
          }}
        >
          <div>
            <h1>복구 코드</h1>
            <p>
              휴대폰을 잃어버렸을 때 인증 앱 대신 쓰는 코드입니다. 지금 한 번만
              보여 주니 안전한 곳에 적어 두세요.
            </p>
          </div>
          <Codes>
            {recovery.codes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </Codes>
          <Button type="submit" variant="primary" size="lg" block>
            적어 두었습니다
          </Button>
        </Panel>
      </Wrap>
    );
  }

  return (
    <Wrap>
      <Panel onSubmit={submitLogin} noValidate autoComplete="off">
        <div>
          <h1>{team ? `${team} 로그인` : "로그인"}</h1>
          <p>관리팀이 등록한 이메일로만 로그인할 수 있습니다.</p>
        </div>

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
          <MaskedInput
            type="text"
            name="jeju-login-secret"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            {...NO_PASSWORD_MANAGER}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Label>

        {errorBox}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          loading={signingIn || otpSetup.isPending}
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
        <Note>
          개발 서버는 비밀번호 칸을 비워도 이메일만으로 들어갑니다. 운영 서버는
          비밀번호와(관리팀은) 인증 앱 코드를 확인합니다.
        </Note>
      </Panel>
    </Wrap>
  );
}

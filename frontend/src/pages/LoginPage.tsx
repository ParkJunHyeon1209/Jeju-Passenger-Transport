import styled from "@emotion/styled";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { errorMessage } from "@/components/ui/States";
import { DEMO_ACCOUNTS, useSession } from "@/hooks/useSession";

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
    font-size: 24px;
    font-weight: 800;
  }

  p {
    margin: 0;
    font-size: 14px;
    color: ${({ theme }) => theme.colors.textSub};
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
    font-size: 13px;
    color: ${({ theme }) => theme.colors.textSub};
  }

  div {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
`;

const Note = styled.p`
  font-size: 12px !important;
  color: ${({ theme }) => theme.colors.textMuted} !important;
`;

export function LoginPage() {
  const [params] = useSearchParams();
  const { signIn, signingIn } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const next = params.get("next") ?? "";
  const team = next.startsWith("/mechanic")
    ? "정비팀"
    : next.startsWith("/admin")
      ? "관리팀"
      : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await signIn(email, params.get("next") ?? undefined);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Wrap>
      <Panel onSubmit={submit} noValidate autoComplete="off">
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
            placeholder="name@jejubus.example"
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

        {error && (
          <ErrorText role="alert">
            <Icon name="alertCircle" size={16} />
            {error}
          </ErrorText>
        )}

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
        <Note>
          로그인 방식(비밀번호 / 이메일 인증 코드)은 R-01 결정 후 확정합니다.
          시안에서는 비밀번호를 확인하지 않습니다.
        </Note>
      </Panel>
    </Wrap>
  );
}

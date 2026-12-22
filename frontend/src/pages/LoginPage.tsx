import styled from "@emotion/styled";
import { useSearchParams } from "react-router";
import { LoginCard } from "@/components/domain/LoginCard";

const Wrap = styled.div`
  display: flex;
  justify-content: center;
  padding: 64px 16px;
`;

export function LoginPage() {
  const [params] = useSearchParams();
  return (
    <Wrap>
      <LoginCard next={params.get("next") ?? ""} />
    </Wrap>
  );
}

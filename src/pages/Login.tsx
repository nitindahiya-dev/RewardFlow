// src/pages/Login.tsx
import { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import styled from 'styled-components';
import {
  Button,
  Input,
  Card,
  CardHeader,
  CardTitle,
  CardBody,
  FormGroup,
  Label,
  PageContainer,
  ConnectWallet,
  MFAVerification,
} from '../components/common';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { loginUser, verifyMFA, resetMFAState } from '../store/slices/authSlice';
import { useToast } from '../components/common/Toast';

const LoginContainer = styled(PageContainer)`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: calc(100vh - 72px);
  padding: clamp(24px, 5vw, 64px) 20px;
  overflow: hidden;

  &::before,
  &::after {
    content: '';
    position: absolute;
    pointer-events: none;
    border-radius: 50%;
    filter: blur(1px);
  }

  &::before {
    width: 420px;
    height: 420px;
    top: -190px;
    right: -150px;
    background: radial-gradient(circle, rgba(143, 62, 190, 0.17), transparent 70%);
  }

  &::after {
    width: 380px;
    height: 380px;
    bottom: -210px;
    left: -140px;
    background: radial-gradient(circle, rgba(93, 54, 155, 0.15), transparent 70%);
  }
`;

const LoginLayout = styled.div`
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(340px, 430px);
  align-items: center;
  gap: clamp(30px, 6vw, 76px);
  width: min(100%, 1000px);
  margin: 0 auto;

  @media (max-width: 820px) {
    grid-template-columns: minmax(0, 1fr);
    max-width: 460px;
    gap: 26px;
  }
`;

const Intro = styled.section`
  color: ${({ theme }) => theme.colors.text};

  @media (max-width: 820px) {
    text-align: center;
  }
`;

const Brand = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 11px;
  margin-bottom: 30px;
  color: ${({ theme }) => theme.colors.text};
  font-size: 16px;
  font-weight: 750;
  letter-spacing: -0.02em;
`;

const BrandMark = styled.div`
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid rgba(173, 91, 216, 0.45);
  border-radius: 12px;
  background: linear-gradient(145deg, rgba(151, 71, 190, 0.25), rgba(88, 46, 134, 0.2));
  color: ${({ theme }) => theme.colors.primary};
  font-size: 20px;
  font-weight: 850;
`;

const Eyebrow = styled.div`
  margin-bottom: 12px;
  color: ${({ theme }) => theme.colors.primary};
  font-size: 11px;
  font-weight: 750;
  text-transform: uppercase;
  letter-spacing: 0.14em;
`;

const IntroTitle = styled.h1`
  max-width: 520px;
  margin: 0;
  color: ${({ theme }) => theme.colors.text};
  font-size: clamp(32px, 4.4vw, 50px);
  line-height: 1.08;
  letter-spacing: -0.045em;
  font-weight: ${({ theme }) => theme.fontWeight.bold};

  @media (max-width: 820px) {
    margin-inline: auto;
    font-size: clamp(30px, 8vw, 40px);
  }
`;

const IntroText = styled.p`
  max-width: 470px;
  margin: 18px 0 0;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 15px;
  line-height: 1.75;

  @media (max-width: 820px) {
    margin-inline: auto;
  }
`;

const BenefitList = styled.div`
  display: grid;
  gap: 15px;
  margin-top: 34px;

  @media (max-width: 820px) {
    display: none;
  }
`;

const Benefit = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 13px;
`;

const BenefitIcon = styled.span`
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: 0 0 28px;
  border-radius: 9px;
  border: 1px solid rgba(151, 71, 190, 0.3);
  background: rgba(151, 71, 190, 0.12);
  color: ${({ theme }) => theme.colors.primary};
`;

const LoginCard = styled(Card)`
  width: 100%;
  max-width: 430px;
  margin: 0 auto;
  padding: 2px;
  overflow: hidden;
  border: 1px solid ${({ theme }) => theme.colors.border};
  background: linear-gradient(155deg, rgba(155, 75, 195, 0.12), ${({ theme }) => theme.colors.surface} 36%);
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.32);
`;

const CardInner = styled.div`
  padding: clamp(22px, 4vw, 34px);
`;

const CardIntro = styled.div`
  margin-bottom: 24px;
`;

const CardHeading = styled(CardTitle)`
  margin: 0;
  font-size: 23px;
  letter-spacing: -0.025em;
`;

const CardSubheading = styled.p`
  margin: 8px 0 0;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 13px;
  line-height: 1.55;
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 2px;
`;

const FieldInput = styled(Input)`
  width: 100%;
`;

const PasswordField = styled.div`
  position: relative;

  input {
    padding-right: 76px;
  }
`;

const PasswordToggle = styled.button`
  position: absolute;
  top: 50%;
  right: 12px;
  transform: translateY(-50%);
  padding: 5px 7px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.primary};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`;

const FormError = styled.div`
  margin: 2px 0 14px;
  padding: 11px 12px;
  border: 1px solid ${({ theme }) => theme.colors.danger};
  border-radius: ${({ theme }) => theme.borderRadius.md};
  background: ${({ theme }) => `${theme.colors.danger}14`};
  color: ${({ theme }) => theme.colors.danger};
  font-size: 12px;
  line-height: 1.5;
`;

const SubmitButton = styled(Button)`
  width: 100%;
  min-height: 46px;
  margin-top: 6px;
`;

const Divider = styled.div`
  display: flex;
  align-items: center;
  gap: 13px;
  margin: 22px 0;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 11px;

  &::before,
  &::after {
    content: '';
    height: 1px;
    flex: 1;
    background: ${({ theme }) => theme.colors.border};
  }
`;

const WalletSection = styled.div`
  display: grid;
  gap: 10px;
`;

const WalletLabel = styled.div`
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 12px;
  text-align: center;
`;

const SecurityNote = styled.p`
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: 7px;
  margin: 20px 0 0;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 11px;
  line-height: 1.55;
  text-align: center;
`;

const LinkText = styled.p`
  margin: 22px 0 0;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 12px;
  text-align: center;

  a {
    color: ${({ theme }) => theme.colors.primary};
    text-decoration: none;
    font-weight: ${({ theme }) => theme.fontWeight.semibold};

    &:hover { text-decoration: underline; }
  }
`;

const MFAWrapper = styled.div`
  position: relative;
  z-index: 1;
  width: min(100%, 460px);
`;

export const Login = () => {
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [passwordVisible, setPasswordVisible] = useState(false);

  const dispatch = useAppDispatch();
  const { isLoading, error, isAuthenticated, mfaRequired, mfaUserId, mfaError } =
    useAppSelector((state) => state.auth);

  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const from = (location.state as any)?.from?.pathname || '/tasks';

  useEffect(() => {
    if (isAuthenticated) navigate(from, { replace: true });
  }, [isAuthenticated, navigate, from]);

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((current) => ({
      ...current,
      [event.target.name]: event.target.value,
    }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const email = formData.email.trim();
    if (!email || !formData.password) {
      showToast('Enter your email and password to continue.', 'error');
      return;
    }

    const result = await dispatch(loginUser({ email, password: formData.password }));

    if (loginUser.fulfilled.match(result)) {
      if (result.payload.mfaRequired) return;

      showToast('Login successful. Welcome back.', 'success');
      navigate(from, { replace: true });
    }
  };

  const handleMFAVerify = async (code: string) => {
    if (!mfaUserId) return;

    const result = await dispatch(verifyMFA({ userId: mfaUserId, code }));
    if (verifyMFA.fulfilled.match(result)) {
      showToast('Verification successful. Welcome back.', 'success');
      navigate(from, { replace: true });
    }
  };

  const handleMFACancel = () => {
    dispatch(resetMFAState());
  };

  if (mfaRequired && mfaUserId) {
    return (
      <LoginContainer>
        <MFAWrapper>
          <MFAVerification
            userId={mfaUserId}
            onVerify={handleMFAVerify}
            onCancel={handleMFACancel}
            isLoading={isLoading}
            error={mfaError}
            title="Two-factor authentication"
            instructions="Enter the 6-digit code from your authenticator app."
          />
        </MFAWrapper>
      </LoginContainer>
    );
  }

  return (
    <LoginContainer>
      <LoginLayout>
        <Intro>
          <Brand>
            <BrandMark>R</BrandMark>
            <span>RewardFlow</span>
          </Brand>
          <Eyebrow>Welcome back</Eyebrow>
          <IntroTitle>Get back to making progress.</IntroTitle>
          <IntroText>
            Sign in to manage your tasks, collaborate with your team, and track rewards
            from one workspace.
          </IntroText>
          <BenefitList>
            <Benefit>
              <BenefitIcon aria-hidden="true">✓</BenefitIcon>
              Keep tasks and deadlines organized.
            </Benefit>
            <Benefit>
              <BenefitIcon aria-hidden="true">↗</BenefitIcon>
              Track on-chain rewards and activity.
            </Benefit>
            <Benefit>
              <BenefitIcon aria-hidden="true">⌁</BenefitIcon>
              Connect with your team in one place.
            </Benefit>
          </BenefitList>
        </Intro>

        <LoginCard>
          <CardInner>
            <CardIntro>
              <CardHeading>Sign in</CardHeading>
              <CardSubheading>Use your email and password, or connect a wallet.</CardSubheading>
            </CardIntro>

            <Form onSubmit={handleSubmit}>
              <FormGroup>
                <Label htmlFor="email">Email address</Label>
                <FieldInput
                  type="email"
                  id="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                  aria-invalid={Boolean(error)}
                />
              </FormGroup>

              <FormGroup>
                <Label htmlFor="password">Password</Label>
                <PasswordField>
                  <FieldInput
                    type={passwordVisible ? 'text' : 'password'}
                    id="password"
                    name="password"
                    value={formData.password}
                    onChange={handleChange}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    required
                  />
                  <PasswordToggle
                    type="button"
                    onClick={() => setPasswordVisible((visible) => !visible)}
                    aria-label={passwordVisible ? 'Hide password' : 'Show password'}
                    aria-pressed={passwordVisible}
                  >
                    {passwordVisible ? 'Hide' : 'Show'}
                  </PasswordToggle>
                </PasswordField>
              </FormGroup>

              {error && <FormError role="alert">{error}</FormError>}

              <SubmitButton type="submit" fullWidth disabled={isLoading}>
                {isLoading ? 'Signing in…' : 'Sign in with email'}
              </SubmitButton>
            </Form>

            <Divider><span>OR</span></Divider>

            <WalletSection>
              <WalletLabel>Continue securely with your wallet</WalletLabel>
              <ConnectWallet
                variant="outline"
                fullWidth
                onSuccess={() => navigate(from, { replace: true })}
              />
            </WalletSection>

            <SecurityNote>
              <span aria-hidden="true">▣</span>
              Your wallet signs a login message only. RewardFlow never asks for your seed phrase or private key.
            </SecurityNote>

            <LinkText>
              Don't have an account? <Link to="/signup">Create an account</Link>
            </LinkText>
          </CardInner>
        </LoginCard>
      </LoginLayout>
    </LoginContainer>
  );
};

export default Login;

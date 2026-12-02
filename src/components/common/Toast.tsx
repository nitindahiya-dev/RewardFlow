// src/components/common/Toast.tsx
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from 'react';
import styled, { css, keyframes } from 'styled-components';
import { ConfettiIcon, TrophyIcon, StarIcon, PartyIcon } from './Icons';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

interface Toast {
  id: string;
  message: string;
  type: ToastType;
  isExiting: boolean;
}

interface ToastContextType {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

const TOAST_DURATION = 4500;
const EXIT_DURATION = 260;
const MAX_VISIBLE_TOASTS = 4;

export const useToast = () => {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error('useToast must be used within ToastProvider');
  }

  return context;
};

const enter = keyframes`
  from {
    opacity: 0;
    transform: translate3d(22px, -4px, 0) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0) scale(1);
  }
`;

const exit = keyframes`
  from {
    opacity: 1;
    transform: translate3d(0, 0, 0) scale(1);
    max-height: 180px;
    margin-bottom: 0;
  }
  to {
    opacity: 0;
    transform: translate3d(18px, -2px, 0) scale(0.98);
    max-height: 0;
    margin-bottom: -10px;
  }
`;

const progress = keyframes`
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
`;

const getAccent = (type: ToastType, theme: any) => {
  switch (type) {
    case 'success':
      return theme.colors.success;
    case 'error':
      return theme.colors.danger;
    case 'warning':
      return theme.colors.warning;
    default:
      return theme.colors.primary;
  }
};

const getSoftAccent = (type: ToastType) => {
  switch (type) {
    case 'success':
      return 'rgba(34, 197, 94, 0.12)';
    case 'error':
      return 'rgba(239, 68, 68, 0.12)';
    case 'warning':
      return 'rgba(245, 158, 11, 0.13)';
    default:
      return 'rgba(168, 85, 247, 0.13)';
  }
};

const ToastContainer = styled.div`
  position: fixed;
  top: max(18px, env(safe-area-inset-top));
  right: max(18px, env(safe-area-inset-right));
  z-index: 10000;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  width: min(420px, calc(100vw - 36px));
  pointer-events: none;

  @media (max-width: 520px) {
    top: max(12px, env(safe-area-inset-top));
    right: 12px;
    left: 12px;
    width: auto;
    align-items: stretch;
  }
`;

const ToastItem = styled.div<{
  $type: ToastType;
  $isExiting: boolean;
}>`
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 15px 14px 17px;
  overflow: hidden;
  pointer-events: auto;
  border: 1px solid ${({ $type, theme }) => `${getAccent($type, theme)}80`};
  border-radius: 14px;
  background:
    linear-gradient(135deg, rgba(255, 255, 255, 0.035), transparent 58%),
    ${({ theme }) => theme.colors.surface};
  box-shadow:
    0 18px 48px rgba(0, 0, 0, 0.34),
    0 4px 14px rgba(0, 0, 0, 0.18),
    0 0 0 1px rgba(255, 255, 255, 0.025);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  animation: ${({ $isExiting }) => ($isExiting ? exit : enter)} ${EXIT_DURATION}ms ease both;

  &:focus-within {
    outline: 2px solid ${({ $type, theme }) => getAccent($type, theme)};
    outline-offset: 3px;
  }

  @media (prefers-reduced-motion: reduce) {
    animation-duration: 1ms;
  }
`;

const IconFrame = styled.div<{ $type: ToastType }>`
  display: grid;
  place-items: center;
  flex: 0 0 36px;
  width: 36px;
  height: 36px;
  margin-top: 1px;
  border-radius: 11px;
  color: ${({ $type, theme }) => getAccent($type, theme)};
  background: ${({ $type }) => getSoftAccent($type)};

  svg {
    display: block;
    width: 19px;
    height: 19px;
  }
`;

const ToastContent = styled.div`
  flex: 1;
  min-width: 0;
  padding: 1px 4px 0 0;
`;

const ToastHeading = styled.div<{ $type: ToastType }>`
  margin: 0 0 3px;
  color: ${({ $type, theme }) => getAccent($type, theme)};
  font-size: 12px;
  font-weight: 750;
  line-height: 1.35;
  letter-spacing: 0.025em;
`;

const ToastMessage = styled.div`
  color: ${({ theme }) => theme.colors.text};
  font-size: 13px;
  font-weight: ${({ theme }) => theme.fontWeight.medium};
  line-height: 1.55;
  overflow-wrap: anywhere;
  word-break: break-word;
`;

const CloseButton = styled.button`
  display: grid;
  place-items: center;
  flex: 0 0 28px;
  width: 28px;
  height: 28px;
  margin: -3px -3px 0 0;
  padding: 0;
  border: 0;
  border-radius: 8px;
  color: ${({ theme }) => theme.colors.textSecondary};
  background: transparent;
  cursor: pointer;
  transition: color 140ms ease, background 140ms ease;

  &:hover {
    color: ${({ theme }) => theme.colors.text};
    background: rgba(255, 255, 255, 0.08);
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }

  svg {
    width: 15px;
    height: 15px;
  }
`;

const ProgressTrack = styled.div<{ $type: ToastType; $isExiting: boolean }>`
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 3px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.055);
  opacity: ${({ $isExiting }) => ($isExiting ? 0 : 1)};

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    transform-origin: left center;
    background: ${({ $type, theme }) => getAccent($type, theme)};
    animation: ${({ $isExiting }) => ($isExiting ? 'none' : css`${progress} ${TOAST_DURATION}ms linear forwards`)};
  }
`;

const CelebrationIcons = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin: 0 5px;
  vertical-align: middle;

  svg {
    width: 18px;
    height: 18px;
    animation: celebrationBounce 650ms ease-in-out;
  }

  @keyframes celebrationBounce {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-4px); }
  }

  @media (prefers-reduced-motion: reduce) {
    svg { animation: none; }
  }
`;

const StatusIcon: React.FC<{ type: ToastType }> = ({ type }) => {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  };

  switch (type) {
    case 'success':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m8 12.2 2.6 2.6L16.5 9" />
        </svg>
      );
    case 'error':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m9 9 6 6M15 9l-6 6" />
        </svg>
      );
    case 'warning':
      return (
        <svg {...common}>
          <path d="M10.3 4.8 2.9 17.5A1.7 1.7 0 0 0 4.4 20h15.2a1.7 1.7 0 0 0 1.5-2.5L13.7 4.8a2 2 0 0 0-3.4 0Z" />
          <path d="M12 9v4.5M12 17h.01" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 10.8v5M12 7.7h.01" />
        </svg>
      );
  }
};

const CloseIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="m7 7 10 10M17 7 7 17" />
  </svg>
);

const getToastTitle = (type: ToastType) => {
  switch (type) {
    case 'success':
      return 'Success';
    case 'error':
      return 'Something went wrong';
    case 'warning':
      return 'Attention';
    default:
      return 'Notification';
  }
};

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const exitTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const autoTimer = timersRef.current.get(id);
    if (autoTimer) {
      clearTimeout(autoTimer);
      timersRef.current.delete(id);
    }

    setToasts((current) =>
      current.map((toast) =>
        toast.id === id ? { ...toast, isExiting: true } : toast
      )
    );

    const existingExitTimer = exitTimersRef.current.get(id);
    if (existingExitTimer) clearTimeout(existingExitTimer);

    const exitTimer = setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
      exitTimersRef.current.delete(id);
    }, EXIT_DURATION);

    exitTimersRef.current.set(id, exitTimer);
  }, []);

  const showToast = useCallback((message: string, type: ToastType = 'info') => {
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const newToast: Toast = {
      id,
      message,
      type,
      isExiting: false,
    };

    setToasts((current) => [...current, newToast].slice(-MAX_VISIBLE_TOASTS));

    const timer = setTimeout(() => dismissToast(id), TOAST_DURATION);
    timersRef.current.set(id, timer);
  }, [dismissToast]);

  useEffect(() => {
    const autoTimers = timersRef.current;
    const exitTimers = exitTimersRef.current;

    return () => {
      autoTimers.forEach(clearTimeout);
      exitTimers.forEach(clearTimeout);
      autoTimers.clear();
      exitTimers.clear();
    };
  }, []);

  const renderMessage = (message: string) => {
    if (message.includes('All tasks completed')) {
      return (
        <>
          <CelebrationIcons>
            <ConfettiIcon size={18} color="#FFD700" />
            <TrophyIcon size={18} color="#FFD700" />
          </CelebrationIcons>
          {message}
          <CelebrationIcons>
            <StarIcon size={17} color="#FFD700" />
            <PartyIcon size={17} color="#FF6B6B" />
          </CelebrationIcons>
        </>
      );
    }

    if (message.includes('badge minted')) {
      return (
        <>
          {message}
          <StarIcon size={17} color="#FFD700" />
        </>
      );
    }

    return message;
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}

      <ToastContainer aria-live="polite" aria-relevant="additions text">
        {toasts.map((toast) => (
          <ToastItem
            key={toast.id}
            $type={toast.type}
            $isExiting={toast.isExiting}
            role={toast.type === 'error' ? 'alert' : 'status'}
            aria-atomic="true"
          >
            <IconFrame $type={toast.type}>
              <StatusIcon type={toast.type} />
            </IconFrame>

            <ToastContent>
              <ToastHeading $type={toast.type}>
                {getToastTitle(toast.type)}
              </ToastHeading>
              <ToastMessage>{renderMessage(toast.message)}</ToastMessage>
            </ToastContent>

            <CloseButton
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismissToast(toast.id)}
            >
              <CloseIcon />
            </CloseButton>

            <ProgressTrack $type={toast.type} $isExiting={toast.isExiting} />
          </ToastItem>
        ))}
      </ToastContainer>
    </ToastContext.Provider>
  );
};

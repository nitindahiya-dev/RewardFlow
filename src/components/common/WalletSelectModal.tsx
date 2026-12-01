// src/components/common/WalletSelectModal.tsx
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import { Button } from './Button';
import { MetaMaskIcon, CoinbaseIcon } from './WalletIcons';

export type Eip1193Provider = {
  request: (args: {
    method: string;
    params?: unknown[] | Record<string, unknown>;
  }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
  isMetaMask?: boolean;
  isPhantom?: boolean;
  isCoinbaseWallet?: boolean;
  isBraveWallet?: boolean;
  isRabby?: boolean;
  isTrust?: boolean;
  isOKXWallet?: boolean;
  isBitKeep?: boolean;
};

type WalletOption = {
  id: string;
  type: string;
  name: string;
  icon?: string;
  rdns?: string;
  provider: Eip1193Provider;
};

declare global {
  interface Window {
    ethereum?: Eip1193Provider & { providers?: Eip1193Provider[] };
    phantom?: { ethereum?: Eip1193Provider };
    coinbaseWalletExtension?: Eip1193Provider;
    rabby?: Eip1193Provider;
    okxwallet?: Eip1193Provider;
    trustwallet?: Eip1193Provider;
    braveEthereum?: Eip1193Provider;
    bitkeep?: { ethereum?: Eip1193Provider };
  }
}

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  box-sizing: border-box;
  padding: 24px;
  overflow-y: auto;
  overscroll-behavior: contain;
  background: rgba(8, 5, 13, 0.78);
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
  animation: walletOverlayIn 160ms ease-out;

  @keyframes walletOverlayIn {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  @media (max-width: 600px) {
    padding: 12px;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const Modal = styled.section`
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  width: min(100%, 440px);
  max-height: min(720px, calc(100dvh - 48px));
  min-height: 280px;
  min-width: 0;
  overflow: hidden;
  box-sizing: border-box;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: 22px;
  background:
    radial-gradient(circle at 100% 0%, rgba(151, 64, 190, 0.16), transparent 42%),
    ${({ theme }) => theme.colors.surface};
  box-shadow: 0 30px 100px rgba(0, 0, 0, 0.62);
  animation: walletModalIn 190ms cubic-bezier(0.2, 0.8, 0.2, 1);

  @keyframes walletModalIn {
    from { opacity: 0; transform: translateY(12px) scale(0.985); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }

  @media (max-width: 600px) {
    width: min(100%, 440px);
    max-height: calc(100dvh - 24px);
    min-height: 260px;
    border-radius: 19px;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const Header = styled.header`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 24px 25px 19px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border};
  background: rgba(18, 12, 25, 0.72);

  @media (max-width: 600px) {
    padding: 20px 18px 16px;
  }
`;

const HeaderCopy = styled.div`
  min-width: 0;
`;

const Title = styled.h2`
  margin: 0;
  color: ${({ theme }) => theme.colors.text};
  font-size: 21px;
  line-height: 1.25;
  font-weight: ${({ theme }) => theme.fontWeight.bold};
  letter-spacing: -0.025em;
`;

const Description = styled.p`
  margin: 7px 0 0;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 13px;
  line-height: 1.5;
`;

const IconButton = styled.button`
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  margin: -4px -5px 0 0;
  border: 1px solid transparent;
  border-radius: 10px;
  color: ${({ theme }) => theme.colors.textSecondary};
  background: transparent;
  cursor: pointer;
  transition: 140ms ease;

  &:hover:not(:disabled) {
    color: ${({ theme }) => theme.colors.text};
    border-color: ${({ theme }) => theme.colors.border};
    background: ${({ theme }) => theme.colors.surfaceLight};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const Body = styled.div`
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 20px 25px 22px;
  scrollbar-width: thin;
  scrollbar-color: ${({ theme }) => theme.colors.primary} transparent;

  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb {
    border-radius: 99px;
    background: ${({ theme }) => theme.colors.primary}99;
  }

  @media (max-width: 600px) {
    padding: 17px 18px 20px;
  }
`;

const SectionHeading = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 0 0 11px;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 10px;
  line-height: 1.4;
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
  text-transform: uppercase;
  letter-spacing: 0.1em;
`;

const Count = styled.span`
  color: ${({ theme }) => theme.colors.primary};
  font-size: 11px;
  letter-spacing: 0;
  text-transform: none;
`;

const WalletList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 22px;
`;

const WalletButton = styled.button<{ $disabled?: boolean }>`
  display: flex;
  align-items: center;
  gap: 13px;
  width: 100%;
  min-height: 76px;
  box-sizing: border-box;
  padding: 13px 15px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: 13px;
  color: ${({ theme }) => theme.colors.text};
  background: ${({ theme }) => theme.colors.surfaceLight};
  text-align: left;
  cursor: ${({ $disabled }) => ($disabled ? 'wait' : 'pointer')};
  opacity: ${({ $disabled }) => ($disabled ? 0.65 : 1)};
  transition: border-color 140ms ease, background 140ms ease, transform 140ms ease, box-shadow 140ms ease;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) => theme.colors.surfaceHover};
    transform: translateY(-1px);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }

  &:active:not(:disabled) { transform: translateY(0); }
`;

const WalletIcon = styled.div`
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  flex: 0 0 42px;

  img {
    display: block;
    width: 36px;
    height: 36px;
    object-fit: contain;
    border-radius: 9px;
  }
`;

const GenericIcon = styled.div`
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  color: #fff;
  background: linear-gradient(145deg, #914ab9, #612d91);
  font-size: 15px;
  font-weight: 750;
`;

const WalletInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const NameRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
`;

const WalletName = styled.span`
  min-width: 0;
  color: ${({ theme }) => theme.colors.text};
  font-size: 14px;
  line-height: 1.35;
  font-weight: ${({ theme }) => theme.fontWeight.semibold};
`;

const Detected = styled.span`
  padding: 3px 7px;
  border-radius: 99px;
  color: ${({ theme }) => theme.colors.success || '#45c88a'};
  background: rgba(62, 190, 125, 0.12);
  font-size: 10px;
  line-height: 1.2;
  font-weight: 700;
`;

const WalletStatus = styled.div`
  margin-top: 4px;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 12px;
  line-height: 1.4;
`;

const Chevron = styled.span`
  flex: 0 0 auto;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 20px;
  line-height: 1;
`;

const EmptyState = styled.div`
  padding: 17px 14px;
  border: 1px dashed ${({ theme }) => theme.colors.border};
  border-radius: 12px;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 13px;
  line-height: 1.55;
  text-align: center;
`;

const ErrorMessage = styled.div`
  margin: 0 0 16px;
  padding: 11px 12px;
  border: 1px solid #d9534f;
  border-radius: 10px;
  color: #ff7772;
  background: rgba(217, 83, 79, 0.1);
  font-size: 12px;
  line-height: 1.5;
`;

const HelpText = styled.p`
  margin: -4px 0 0;
  color: ${({ theme }) => theme.colors.textSecondary};
  font-size: 11px;
  line-height: 1.55;
`;

const Footer = styled.footer`
  padding: 15px 25px 20px;
  border-top: 1px solid ${({ theme }) => theme.colors.border};
  background: rgba(18, 12, 25, 0.72);

  @media (max-width: 600px) {
    padding: 13px 18px max(16px, env(safe-area-inset-bottom));
  }
`;

const CancelButton = styled(Button)`
  width: 100%;
  min-height: 42px;
`;

type Eip6963Detail = {
  info: { uuid: string; name: string; icon: string; rdns?: string };
  provider: Eip1193Provider;
};

interface WalletSelectModalProps {
  onSelect: (walletType: string, provider?: Eip1193Provider, walletName?: string) => void | Promise<void>;
  onClose: () => void;
}

const normalizeType = (name: string, rdns = '', uuid = ''): string => {
  const identity = `${name} ${rdns}`.toLowerCase();

  if (identity.includes('phantom')) return 'phantom';
  if (identity.includes('metamask')) return 'metamask';
  if (identity.includes('coinbase')) return 'coinbase';
  if (identity.includes('rabby')) return 'rabby';
  if (identity.includes('brave')) return 'brave';
  if (identity.includes('trust')) return 'trust';
  if (identity.includes('okx')) return 'okx';
  if (identity.includes('bitget') || identity.includes('bitkeep')) return 'bitget';

  const slug = `${rdns || name || uuid}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `injected:${slug || uuid}`;
};

const identifyProvider = (provider: Eip1193Provider, index: number, forcedType?: string): Omit<WalletOption, 'id'> => {
  if (forcedType === 'phantom' || provider.isPhantom) return { type: 'phantom', name: 'Phantom', provider };
  if (provider.isMetaMask) return { type: 'metamask', name: 'MetaMask', provider };
  if (provider.isCoinbaseWallet) return { type: 'coinbase', name: 'Coinbase Wallet', provider };
  if (provider.isRabby) return { type: 'rabby', name: 'Rabby Wallet', provider };
  if (provider.isBraveWallet) return { type: 'brave', name: 'Brave Wallet', provider };
  if (provider.isTrust) return { type: 'trust', name: 'Trust Wallet', provider };
  if (provider.isOKXWallet) return { type: 'okx', name: 'OKX Wallet', provider };
  if (provider.isBitKeep) return { type: 'bitget', name: 'Bitget Wallet', provider };
  return { type: `injected:wallet-${index + 1}`, name: `Browser Wallet ${index + 1}`, provider };
};

const getLegacyProviders = (): WalletOption[] => {
  const candidates: Array<{ provider: Eip1193Provider; forcedType?: string }> = [];
  const phantomProvider = window.phantom?.ethereum;

  // Explicitly label Phantom's namespaced EVM provider; it may not set isPhantom.
  if (phantomProvider) candidates.push({ provider: phantomProvider, forcedType: 'phantom' });

  const injected = window.ethereum;
  if (Array.isArray(injected?.providers)) {
    injected.providers.forEach((provider) => {
      candidates.push({
        provider,
        forcedType: provider === phantomProvider ? 'phantom' : undefined,
      });
    });
  } else if (injected) {
    candidates.push({
      provider: injected,
      forcedType: injected === phantomProvider ? 'phantom' : undefined,
    });
  }

  const namedProviders: Array<{ provider?: Eip1193Provider; forcedType?: string }> = [
    { provider: window.coinbaseWalletExtension },
    { provider: window.rabby },
    { provider: window.okxwallet },
    { provider: window.trustwallet },
    { provider: window.braveEthereum },
    { provider: window.bitkeep?.ethereum },
  ];
  namedProviders.forEach((item) => {
    if (item.provider) candidates.push({ provider: item.provider, forcedType: item.forcedType });
  });

  const seen = new Set<Eip1193Provider>();
  const result: WalletOption[] = [];
  candidates.forEach(({ provider, forcedType }, index) => {
    if (!provider || typeof provider.request !== 'function' || seen.has(provider)) return;
    seen.add(provider);
    const item = identifyProvider(provider, index, forcedType);
    result.push({ ...item, id: `legacy:${item.type}` });
  });
  return result;
};

const knownTypes = new Set(['metamask', 'phantom', 'coinbase', 'rabby', 'brave', 'trust', 'okx', 'bitget']);

export const WalletSelectModal = ({ onSelect, onClose }: WalletSelectModalProps) => {
  const [wallets, setWallets] = useState<WalletOption[]>([]);
  const [isConnecting, setIsConnecting] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState('');
  const [portalReady, setPortalReady] = useState(false);

  const modalRef = useRef<HTMLElement>(null!);
  const onCloseRef = useRef(onClose);
  const isConnectingRef = useRef(false);

  onCloseRef.current = onClose;
  isConnectingRef.current = Boolean(isConnecting);

  const countLabel = useMemo(() => `${wallets.length} detected`, [wallets.length]);

  useEffect(() => {
    setPortalReady(true);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const activeElement = document.activeElement as HTMLElement | null;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isConnectingRef.current) {
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') return;
      const focusable = modalRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), a[href], input:not(:disabled), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const discovered = new Map<string, WalletOption>();
    let active = true;

    const publish = () => {
      if (!active) return;
      const priority = ['metamask', 'phantom', 'coinbase', 'rabby', 'brave', 'trust', 'okx', 'bitget'];
      setWallets([...discovered.values()].sort((a, b) => {
        const ai = priority.indexOf(a.type);
        const bi = priority.indexOf(b.type);
        return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi) || a.name.localeCompare(b.name);
      }));
    };

    const addWallet = (wallet: WalletOption) => {
      // Known wallet families are deduplicated even when exposed through multiple injection APIs.
      const key = knownTypes.has(wallet.type)
        ? `known:${wallet.type}`
        : wallet.rdns
          ? `rdns:${wallet.rdns.toLowerCase()}`
          : `provider:${wallet.id}`;

      const current = discovered.get(key);
      if (!current) {
        discovered.set(key, { ...wallet, id: key });
      } else if ((!current.icon && wallet.icon) || (!current.rdns && wallet.rdns)) {
        discovered.set(key, { ...current, ...wallet, id: key });
      }
      publish();
    };

    const announce = (event: Event) => {
      const detail = (event as CustomEvent<Eip6963Detail>).detail;
      if (!detail?.provider || !detail.info?.name) return;

      addWallet({
        id: detail.info.uuid || detail.info.rdns || detail.info.name,
        type: normalizeType(detail.info.name, detail.info.rdns, detail.info.uuid),
        name: detail.info.name,
        icon: detail.info.icon,
        rdns: detail.info.rdns,
        provider: detail.provider,
      });
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('eip6963:announceProvider', announce as EventListener);
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    getLegacyProviders().forEach(addWallet);

    const focusTimer = window.setTimeout(() => {
      modalRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('eip6963:announceProvider', announce as EventListener);
      document.body.style.overflow = previousOverflow;
      activeElement?.focus?.();
    };
  }, []);

  const selectWallet = async (walletType: string, provider?: Eip1193Provider, walletName?: string) => {
    const key = provider ? `${walletType}:${walletName || 'wallet'}` : walletType;
    setIsConnecting(key);
    setConnectionError('');

    try {
      await onSelect(walletType, provider, walletName);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Wallet connection failed. Please try again.';
      setConnectionError(message);
      console.error(`Failed to connect ${walletName || walletType}:`, error);
    } finally {
      setIsConnecting(null);
    }
  };

  const renderIcon = (wallet: WalletOption) => {
    if (wallet.icon) return <img src={wallet.icon} alt="" />;
    if (wallet.type === 'metamask') return <MetaMaskIcon size={32} />;
    if (wallet.type === 'coinbase') return <CoinbaseIcon size={32} />;
    return <GenericIcon>{wallet.name.trim().charAt(0).toUpperCase() || 'W'}</GenericIcon>;
  };

  if (!portalReady) return null;

  return createPortal(
    <Overlay
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isConnecting) onClose();
      }}
    >
      <Modal
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="wallet-modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <Header>
          <HeaderCopy>
            <Title id="wallet-modal-title">Connect a wallet</Title>
            <Description>Choose a wallet to securely connect to RewardFlow.</Description>
          </HeaderCopy>
          <IconButton
            type="button"
            aria-label="Close wallet selector"
            onClick={onClose}
            disabled={Boolean(isConnecting)}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </IconButton>
        </Header>

        <Body>
          {connectionError && <ErrorMessage role="alert">{connectionError}</ErrorMessage>}

          <SectionHeading>
            <span>Installed wallets</span>
            <Count>{countLabel}</Count>
          </SectionHeading>

          <WalletList>
            {wallets.length === 0 ? (
              <EmptyState>
                No browser wallets detected. Install an EVM-compatible wallet or use WalletConnect below.
              </EmptyState>
            ) : (
              wallets.map((wallet) => {
                const connecting = isConnecting?.startsWith(`${wallet.type}:`);
                return (
                  <WalletButton
                    key={wallet.id}
                    type="button"
                    onClick={() => void selectWallet(wallet.type, wallet.provider, wallet.name)}
                    disabled={Boolean(isConnecting)}
                    $disabled={Boolean(isConnecting)}
                    aria-label={`Connect ${wallet.name}`}
                  >
                    <WalletIcon>{renderIcon(wallet)}</WalletIcon>
                    <WalletInfo>
                      <NameRow>
                        <WalletName>{wallet.name}</WalletName>
                        {!connecting && <Detected>Detected</Detected>}
                      </NameRow>
                      <WalletStatus>
                        {connecting ? 'Waiting for wallet approval…' : 'Available in this browser'}
                      </WalletStatus>
                    </WalletInfo>
                    <Chevron aria-hidden="true">›</Chevron>
                  </WalletButton>
                );
              })
            )}
          </WalletList>
          <SectionHeading><span>Connection note</span></SectionHeading>
          <HelpText>
            Choose an installed EVM wallet. WalletConnect QR support is not configured in this project yet.
            Phantom must expose its Ethereum provider to sign Sepolia transactions.
          </HelpText>

          <HelpText>
            RewardFlow uses EVM-compatible wallets on Sepolia. Phantom must have its Ethereum provider enabled; a Solana-only connection cannot sign Ethereum transactions.
          </HelpText>
        </Body>

        <Footer>
          <CancelButton variant="outline" onClick={onClose} disabled={Boolean(isConnecting)}>
            Cancel
          </CancelButton>
        </Footer>
      </Modal>
    </Overlay>,
    document.body,
  );
};

export default WalletSelectModal;

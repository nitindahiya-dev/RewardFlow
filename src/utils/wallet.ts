// src/utils/wallet.ts
import { ethers } from 'ethers';

export type WalletType =
  | 'metamask'
  | 'phantom'
  | 'coinbase'
  | 'rabby'
  | 'brave'
  | 'trust'
  | 'okx'
  | 'bitget'
  | `injected:${string}`
  | 'walletconnect';

export type Eip1193Provider = {
  request: (args: { method: string; params?: unknown[] | Record<string, unknown> }) => Promise<unknown>;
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

export interface WalletProvider {
  name: string;
  type: WalletType;
  isAvailable: boolean;
}

type WalletCandidate = {
  type: WalletType;
  name: string;
  provider: Eip1193Provider;
  rdns?: string;
};

type WindowWithWallets = Window & {
  ethereum?: Eip1193Provider & { providers?: Eip1193Provider[] };
  phantom?: { ethereum?: Eip1193Provider };
  coinbaseWalletExtension?: Eip1193Provider;
  rabby?: Eip1193Provider;
  okxwallet?: Eip1193Provider;
  trustwallet?: Eip1193Provider;
  braveEthereum?: Eip1193Provider;
  bitkeep?: { ethereum?: Eip1193Provider };
};

const WALLET_SELECTION_KEY = 'rewardflow.selectedEvmWallet.v1';
const SEPOLIA_CHAIN_ID = 11155111n;
const SEPOLIA_CHAIN_HEX = '0xaa36a7';

let activeWalletProvider: Eip1193Provider | null = null;
let activeWalletType: WalletType | null = null;
let activeWalletAddress: string | null = null;

const getWindowWallets = (): WindowWithWallets => window as WindowWithWallets;

const isEip1193Provider = (value: unknown): value is Eip1193Provider =>
  Boolean(value && typeof value === 'object' && typeof (value as Eip1193Provider).request === 'function');

const getErrorCode = (error: unknown): number | undefined => {
  if (!error || typeof error !== 'object') return undefined;
  const value = error as any;
  return value.code ?? value.info?.error?.code ?? value.data?.originalError?.code;
};

const walletTypeFromIdentity = (
  name: string,
  rdns = '',
  provider?: Eip1193Provider,
  uuid = '',
): WalletType => {
  const identity = `${name} ${rdns}`.toLowerCase();
  if (identity.includes('phantom') || provider?.isPhantom) return 'phantom';
  if (identity.includes('metamask') || provider?.isMetaMask) return 'metamask';
  if (identity.includes('coinbase') || provider?.isCoinbaseWallet) return 'coinbase';
  if (identity.includes('rabby') || provider?.isRabby) return 'rabby';
  if (identity.includes('brave') || provider?.isBraveWallet) return 'brave';
  if (identity.includes('trust') || provider?.isTrust) return 'trust';
  if (identity.includes('okx') || provider?.isOKXWallet) return 'okx';
  if (identity.includes('bitget') || identity.includes('bitkeep') || provider?.isBitKeep) return 'bitget';

  const slug = (rdns || name || uuid).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `injected:${slug || uuid || 'browser-wallet'}`;
};

const walletName = (type: WalletType): string => {
  const names: Partial<Record<WalletType, string>> = {
    metamask: 'MetaMask',
    phantom: 'Phantom',
    coinbase: 'Coinbase Wallet',
    rabby: 'Rabby Wallet',
    brave: 'Brave Wallet',
    trust: 'Trust Wallet',
    okx: 'OKX Wallet',
    bitget: 'Bitget Wallet',
    walletconnect: 'WalletConnect',
  };
  return names[type] ?? 'Selected browser wallet';
};

const readSavedSelection = (): { type: WalletType; address?: string } | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(WALLET_SELECTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.type !== 'string') return null;
    return {
      type: parsed.type as WalletType,
      address: typeof parsed.address === 'string' ? parsed.address : undefined,
    };
  } catch {
    return null;
  }
};

export const setActiveWalletProvider = (
  provider: Eip1193Provider | null,
  type: WalletType | null = null,
  address?: string,
): void => {
  activeWalletProvider = provider;
  activeWalletType = type;
  activeWalletAddress = address && ethers.isAddress(address) ? ethers.getAddress(address) : null;

  if (typeof window === 'undefined') return;
  try {
    if (provider && type) {
      // Only persist the public wallet type/address, never keys or signatures.
      window.localStorage.setItem(WALLET_SELECTION_KEY, JSON.stringify({
        type,
        address: activeWalletAddress,
      }));
    } else {
      window.localStorage.removeItem(WALLET_SELECTION_KEY);
    }
  } catch {
    // Storage can be unavailable in privacy-restricted browser contexts.
  }
};

export const getActiveWalletProvider = (): Eip1193Provider | null => activeWalletProvider;
export const getActiveWalletType = (): WalletType | null => activeWalletType;

const getLegacyCandidates = (): WalletCandidate[] => {
  if (typeof window === 'undefined') return [];
  const w = getWindowWallets();
  const candidates: WalletCandidate[] = [];

  // Namespaced Phantom EVM provider is authoritative, even when isPhantom is absent.
  if (isEip1193Provider(w.phantom?.ethereum)) {
    candidates.push({ type: 'phantom', name: 'Phantom', provider: w.phantom!.ethereum! });
  }

  const injected = w.ethereum;
  const injectedList = Array.isArray(injected?.providers)
    ? injected.providers
    : injected ? [injected] : [];

  injectedList.forEach((provider, index) => {
    if (!isEip1193Provider(provider)) return;
    const type = walletTypeFromIdentity('', '', provider, `wallet-${index + 1}`);
    candidates.push({ type, name: walletName(type), provider });
  });

  const named: Array<{ provider?: Eip1193Provider; type: WalletType; name: string }> = [
    { provider: w.coinbaseWalletExtension, type: 'coinbase', name: 'Coinbase Wallet' },
    { provider: w.rabby, type: 'rabby', name: 'Rabby Wallet' },
    { provider: w.okxwallet, type: 'okx', name: 'OKX Wallet' },
    { provider: w.trustwallet, type: 'trust', name: 'Trust Wallet' },
    { provider: w.braveEthereum, type: 'brave', name: 'Brave Wallet' },
    { provider: w.bitkeep?.ethereum, type: 'bitget', name: 'Bitget Wallet' },
  ];
  named.forEach((item) => {
    if (isEip1193Provider(item.provider)) {
      candidates.push({ type: item.type, name: item.name, provider: item.provider });
    }
  });

  const seen = new Set<Eip1193Provider>();
  return candidates.filter((candidate) => {
    if (seen.has(candidate.provider)) return false;
    seen.add(candidate.provider);
    return true;
  });
};

const discoverWalletCandidates = async (): Promise<WalletCandidate[]> => {
  if (typeof window === 'undefined') return [];
  const announced: WalletCandidate[] = [];

  const handleAnnouncement = (event: Event) => {
    const detail = (event as CustomEvent).detail;
    if (!detail?.provider || !detail?.info?.name || !isEip1193Provider(detail.provider)) return;
    const info = detail.info;
    const type = walletTypeFromIdentity(info.name, info.rdns, detail.provider, info.uuid);
    announced.push({ type, name: info.name, provider: detail.provider, rdns: info.rdns });
  };

  window.addEventListener('eip6963:announceProvider', handleAnnouncement as EventListener);
  window.dispatchEvent(new Event('eip6963:requestProvider'));
  await new Promise((resolve) => window.setTimeout(resolve, 300));
  window.removeEventListener('eip6963:announceProvider', handleAnnouncement as EventListener);

  const all = [...getLegacyCandidates(), ...announced];
  const seen = new Set<Eip1193Provider>();
  return all.filter((candidate) => {
    if (seen.has(candidate.provider)) return false;
    seen.add(candidate.provider);
    return true;
  });
};

/**
 * Restore the wallet selected at login after a browser refresh.
 * It first uses the in-memory provider, then rediscovers the saved wallet
 * through EIP-6963/legacy injection. When an expected address is supplied,
 * it will only return a provider whose authorized account matches that address
 * (or the saved wallet provider so it can request accounts and validate it).
 */
export const resolveActiveWalletProvider = async (
  expectedAddress?: string,
): Promise<Eip1193Provider> => {
  if (typeof window === 'undefined') throw new Error('Wallet connections are only available in a browser.');

  const saved = readSavedSelection();
  const targetAddress = expectedAddress && ethers.isAddress(expectedAddress)
    ? ethers.getAddress(expectedAddress).toLowerCase()
    : saved?.address && ethers.isAddress(saved.address)
      ? ethers.getAddress(saved.address).toLowerCase()
      : activeWalletAddress?.toLowerCase();

  // Fast path for normal in-app navigation: validate the in-memory provider
  // before doing EIP-6963 discovery. This also avoids repeated discovery delays
  // when PublicTasks checks several tasks in sequence.
  if (activeWalletProvider) {
    try {
      const activeAccounts = await activeWalletProvider.request({ method: 'eth_accounts' });
      const activeMatches = Array.isArray(activeAccounts) && activeAccounts.some((account) =>
        typeof account === 'string' && ethers.isAddress(account) &&
        (!targetAddress || ethers.getAddress(account).toLowerCase() === targetAddress)
      );
      if (activeMatches || (!targetAddress && activeWalletProvider)) {
        return activeWalletProvider;
      }
    } catch {
      // Fall through to rediscovery if the provider has gone stale.
    }
  }

  const candidates = await discoverWalletCandidates();
  const activeCandidate = activeWalletProvider && activeWalletType
    ? [{ type: activeWalletType, name: walletName(activeWalletType), provider: activeWalletProvider }]
    : [];

  const combined = [...activeCandidate, ...candidates];
  const seen = new Set<Eip1193Provider>();
  const unique = combined.filter((candidate) => {
    if (seen.has(candidate.provider)) return false;
    seen.add(candidate.provider);
    return true;
  });

  unique.sort((a, b) => {
    const aSaved = saved?.type === a.type ? 0 : 1;
    const bSaved = saved?.type === b.type ? 0 : 1;
    const aActive = a.provider === activeWalletProvider ? 0 : 1;
    const bActive = b.provider === activeWalletProvider ? 0 : 1;
    return aSaved - bSaved || aActive - bActive;
  });

  let savedTypeCandidate: WalletCandidate | undefined;
  for (const candidate of unique) {
    if (saved?.type === candidate.type) savedTypeCandidate = candidate;
    try {
      const accounts = await candidate.provider.request({ method: 'eth_accounts' });
      if (Array.isArray(accounts) && accounts.some((account) =>
        typeof account === 'string' && ethers.isAddress(account) &&
        (!targetAddress || ethers.getAddress(account).toLowerCase() === targetAddress)
      )) {
        setActiveWalletProvider(candidate.provider, candidate.type, targetAddress || String(accounts[0]));
        return candidate.provider;
      }
    } catch {
      // Continue to the next installed provider.
    }
  }

  // The chosen extension may be locked or no longer authorized on this origin.
  // Return only the previously selected wallet type; ContractService will call
  // eth_requestAccounts and verify the account before using it.
  if (savedTypeCandidate) {
    setActiveWalletProvider(savedTypeCandidate.provider, savedTypeCandidate.type, saved?.address);
    return savedTypeCandidate.provider;
  }

  if (activeWalletProvider && !targetAddress) return activeWalletProvider;

  if (saved?.type) {
    throw new Error(`${walletName(saved.type)} was previously selected but is not detected. Reinstall/enable it, then reconnect your wallet.`);
  }

  throw new Error('No selected EVM wallet is available. Click Connect Wallet and connect your wallet again.');
};

export const ensureSepoliaNetwork = async (provider: Eip1193Provider): Promise<void> => {
  const current = await provider.request({ method: 'eth_chainId' });
  if (BigInt(String(current)) !== SEPOLIA_CHAIN_ID) {
    try {
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: SEPOLIA_CHAIN_HEX }],
      });
    } catch (error) {
      const code = getErrorCode(error);
      if (code === 4001) throw new Error('Network switch was rejected. Switch the selected wallet to Sepolia to continue.');
      if (code === 4902) throw new Error('Sepolia is not configured in this wallet. Add Sepolia and try again.');
      throw error;
    }
  }

  const confirmed = await provider.request({ method: 'eth_chainId' });
  if (BigInt(String(confirmed)) !== SEPOLIA_CHAIN_ID) {
    throw new Error('The selected wallet is not connected to Sepolia (chain ID 11155111).');
  }
};

export const getWalletProvider = async (
  type: WalletType,
  selectedProvider?: Eip1193Provider,
): Promise<ethers.BrowserProvider | null> => {
  if (type === 'walletconnect') return null;
  const raw = selectedProvider ?? (await resolveActiveWalletProvider());
  if (!raw) return null;
  return new ethers.BrowserProvider(raw as any, 'any');
};

export const connectWallet = async (
  type: WalletType,
  selectedProvider?: Eip1193Provider,
): Promise<{
  address: string;
  signer: ethers.JsonRpcSigner;
  provider: ethers.BrowserProvider;
  walletProvider: Eip1193Provider;
  walletType: WalletType;
}> => {
  if (type === 'walletconnect') {
    throw new Error('WalletConnect QR support is not configured yet. Choose an installed browser wallet instead.');
  }

  const raw = selectedProvider ?? (await resolveActiveWalletProvider());
  if (!raw) throw new Error(`${walletName(type)} provider was not found.`);

  try {
    const accounts = await raw.request({ method: 'eth_requestAccounts' });
    if (!Array.isArray(accounts) || typeof accounts[0] !== 'string' || !ethers.isAddress(accounts[0])) {
      throw new Error(`${walletName(type)} did not return an account. Unlock the wallet and try again.`);
    }

    await ensureSepoliaNetwork(raw);
    const browserProvider = new ethers.BrowserProvider(raw as any, 'any');
    const signer = await browserProvider.getSigner(accounts[0]);
    const address = ethers.getAddress(await signer.getAddress());

    setActiveWalletProvider(raw, type, address);
    return { address, signer, provider: browserProvider, walletProvider: raw, walletType: type };
  } catch (error) {
    if (getErrorCode(error) === 4001) throw new Error('Wallet connection or signature request was rejected.');
    throw error;
  }
};

export const signMessage = async (signer: ethers.JsonRpcSigner, message: string): Promise<string> => {
  try {
    return await signer.signMessage(message);
  } catch (error) {
    if (getErrorCode(error) === 4001) throw new Error('Signature request was rejected.');
    throw error;
  }
};

export const getAvailableWallets = (): WalletProvider[] => {
  if (typeof window === 'undefined') return [];
  const candidates = getLegacyCandidates();
  const types: WalletType[] = ['metamask', 'phantom', 'coinbase', 'rabby', 'brave', 'trust', 'okx', 'bitget'];
  return types.map((type) => ({
    name: walletName(type),
    type,
    isAvailable: candidates.some((candidate) => candidate.type === type),
  }));
};

export const isMetaMaskInstalled = (): boolean => getAvailableWallets().some((wallet) => wallet.type === 'metamask' && wallet.isAvailable);
export const isCoinbaseWalletInstalled = (): boolean => getAvailableWallets().some((wallet) => wallet.type === 'coinbase' && wallet.isAvailable);
export const isAnyWalletAvailable = (): boolean => getAvailableWallets().some((wallet) => wallet.isAvailable);

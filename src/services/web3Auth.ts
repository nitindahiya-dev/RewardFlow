// src/services/web3Auth.ts
import { ethers } from 'ethers';
import {
  connectWallet,
  signMessage,
  type WalletType,
  type Eip1193Provider,
} from '../utils/wallet';
import { API_ENDPOINTS } from '../config/api';

interface NonceResponse {
  nonce: string;
}

interface Web3VerifyResponse {
  message: string;
  token: string;
  user: {
    id: string;
    name: string;
    email?: string;
    walletAddress?: string;
  };
}

const readApiError = async (response: Response, fallback: string): Promise<string> => {
  try {
    const data = await response.json();
    return typeof data?.error === 'string' ? data.error : fallback;
  } catch {
    return fallback;
  }
};

/**
 * Request a one-time nonce from the backend.
 */
export const requestNonce = async (walletAddress: string): Promise<string> => {
  const response = await fetch(API_ENDPOINTS.AUTH.WEB3_NONCE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ walletAddress }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response, 'Failed to request authentication nonce.'));
  }

  const data = await response.json() as NonceResponse;
  if (!data?.nonce || typeof data.nonce !== 'string') {
    throw new Error('The authentication server returned an invalid nonce.');
  }

  return data.nonce;
};

/**
 * Verify the wallet signature and authenticate the user.
 */
export const verifyWeb3Auth = async (
  walletAddress: string,
  signature: string,
  nonce: string,
): Promise<Web3VerifyResponse> => {
  const response = await fetch(API_ENDPOINTS.AUTH.WEB3_VERIFY, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ walletAddress, signature, nonce }),
  });

  if (!response.ok) {
    throw new Error(await readApiError(response, 'Failed to verify wallet signature.'));
  }

  return response.json() as Promise<Web3VerifyResponse>;
};

/**
 * IMPORTANT:
 * This message must remain byte-for-byte identical to the message created
 * by backend/src/server.ts in POST /api/auth/web3-verify:
 *
 *   const message = `Sign in to TaskManager\n\nNonce: ${nonce}`;
 *
 * Do not add the wallet address or change "TaskManager" unless the backend
 * verification message is updated to the same exact format.
 */
export const createWalletAuthMessage = (nonce: string): string =>
  `Sign in to TaskManager\n\nNonce: ${nonce}`;

/**
 * Complete EVM wallet authentication using the exact wallet selected in the modal.
 */
export const authenticateWithWallet = async (
  walletType: WalletType,
  selectedProvider?: Eip1193Provider,
): Promise<{
  token: string;
  user: Web3VerifyResponse['user'];
  walletAddress: string;
}> => {
  // Connect using the exact EIP-1193 provider chosen in the wallet selector.
  const connection = await connectWallet(walletType, selectedProvider);
  const { address, signer } = connection;

  // 1. Request a fresh backend nonce.
  const nonce = await requestNonce(address);

  // 2. Sign the exact message expected by the current backend.
  const message = createWalletAuthMessage(nonce);
  const signature = await signMessage(signer, message);

  // 3. Locally recover the signer before sending the request.
  // This catches a provider/account mismatch on the client side.
  let recoveredAddress: string;
  try {
    recoveredAddress = ethers.getAddress(ethers.verifyMessage(message, signature));
  } catch {
    throw new Error('The selected wallet returned an invalid message signature. Please reconnect and try again.');
  }

  if (recoveredAddress.toLowerCase() !== address.toLowerCase()) {
    throw new Error(
      `The selected wallet signed with a different account (${recoveredAddress}) than the connected account (${address}). Reconnect the intended wallet.`
    );
  }

  // 4. Verify with backend using the same nonce, message signature and address.
  const result = await verifyWeb3Auth(address, signature, nonce);

  if (!result?.token || !result?.user) {
    throw new Error('The authentication server returned an incomplete login response.');
  }

  return {
    token: result.token,
    user: result.user,
    walletAddress: address,
  };
};

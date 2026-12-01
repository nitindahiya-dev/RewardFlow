// src/components/common/ConnectWallet.tsx
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { Button } from './Button';
import { WalletSelectModal } from './WalletSelectModal';
import type { Eip1193Provider as SelectedWalletProvider } from './WalletSelectModal';
import type { WalletType } from '../../utils/wallet';
import { authenticateWithWallet } from '../../services/web3Auth';
import { useAppDispatch } from '../../store/hooks';
import { loginWithWallet } from '../../store/slices/authSlice';
import { useToast } from './Toast';

const ConnectWalletButton = styled(Button)`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing.sm};
`;

interface ConnectWalletProps {
  variant?: 'primary' | 'secondary' | 'outline';
  fullWidth?: boolean;
  onSuccess?: () => void;
}

const readableError = (error: unknown): string => {
  const message = error instanceof Error ? error.message : 'Failed to connect wallet.';
  if (/user rejected|request rejected|rejected by user/i.test(message)) {
    return 'Connection was cancelled in your wallet.';
  }
  return message;
};

export const ConnectWallet = ({
  variant = 'primary',
  fullWidth = false,
  onSuccess,
}: ConnectWalletProps) => {
  const [showModal, setShowModal] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { showToast } = useToast();

  // Let EIP-6963 discovery in the modal choose the provider. Do not inspect
  // window.ethereum here because it may belong to a different extension.
  const handleConnect = () => setShowModal(true);

  const handleWalletSelect = async (
    selectedType: string,
    selectedProvider?: SelectedWalletProvider,
    walletName?: string,
  ): Promise<void> => {
    if (isConnecting) return;
    setIsConnecting(true);

    try {
      const result = await authenticateWithWallet(
        selectedType as WalletType,
        selectedProvider as SelectedWalletProvider | undefined,
      );

      await dispatch(loginWithWallet({
        user: result.user,
        token: result.token,
        walletAddress: result.walletAddress,
      }));

      setShowModal(false);
      showToast(`${walletName || 'Wallet'} connected successfully!`, 'success');
      if (onSuccess) onSuccess();
      else navigate('/tasks');
    } catch (error) {
      console.error('Wallet connection error:', error);
      // Rethrow so the modal can render an actionable inline error.
      throw new Error(readableError(error));
    } finally {
      setIsConnecting(false);
    }
  };

  const handleCloseModal = () => {
    if (!isConnecting) setShowModal(false);
  };

  return (
    <>
      <ConnectWalletButton
        variant={variant}
        fullWidth={fullWidth}
        onClick={handleConnect}
        disabled={isConnecting}
      >
        {isConnecting ? 'Connecting…' : '🔗 Connect Wallet'}
      </ConnectWalletButton>

      {showModal && (
        <WalletSelectModal
          onSelect={handleWalletSelect}
          onClose={handleCloseModal}
        />
      )}
    </>
  );
};

export default ConnectWallet;

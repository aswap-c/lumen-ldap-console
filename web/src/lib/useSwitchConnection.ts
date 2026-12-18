import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './auth';
import { useToast } from './toast';

/**
 * Ends the current LDAP session and lands on the login page so the operator can
 * pick a saved connection or fill in another directory. Saved connections stay in
 * localStorage; only the server session is closed.
 */
export function useSwitchConnection(): {
  switching: boolean;
  switchConnection: () => Promise<void>;
} {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [switching, setSwitching] = useState(false);

  const switchConnection = useCallback(async () => {
    if (switching) return;
    setSwitching(true);
    try {
      await logout();
      toast.info('已断开当前目录连接', '请选择已保存的连接，或填写新的 LDAP 目录地址');
      navigate('/login', { replace: true });
    } finally {
      setSwitching(false);
    }
  }, [switching, logout, navigate, toast]);

  return { switching, switchConnection };
}

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { UserSummary } from '@autodesk/shared-types';
import type { LoginInput } from '@autodesk/validation';
import { getMeApi, loginApi, logoutApi, refreshApi, ApiError } from '../services/api';

interface AuthContextType {
  user: UserSummary | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSessionExpired: boolean;
  login: (input: LoginInput) => Promise<UserSummary>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<boolean>;
  closeSessionExpiredModal: () => void;
  setUser: (user: UserSummary | null) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSessionExpired, setIsSessionExpired] = useState<boolean>(false);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    try {
      const result = await refreshApi();
      setUser(result.user);
      setIsSessionExpired(false);
      return true;
    } catch {
      setUser(null);
      return false;
    }
  }, []);

  const initAuth = useCallback(async () => {
    setIsLoading(true);
    try {
      // First try fetching current user profile using existing session
      const currentUser = await getMeApi();
      setUser(currentUser);
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'UNAUTHORIZED' || err.code === 'NOT_FOUND')) {
        // Attempt session recovery via refresh token cookie
        const refreshed = await refreshSession();
        if (!refreshed) {
          setUser(null);
        }
      } else {
        setUser(null);
      }
    } finally {
      setIsLoading(false);
    }
  }, [refreshSession]);

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  const login = async (input: LoginInput): Promise<UserSummary> => {
    setIsLoading(true);
    try {
      const result = await loginApi(input);
      setUser(result.user);
      setIsSessionExpired(false);
      return result.user;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async (): Promise<void> => {
    try {
      await logoutApi();
    } catch {
      // Proceed with client logout even if backend fails
    } finally {
      setUser(null);
      setIsSessionExpired(false);
    }
  };

  const closeSessionExpiredModal = () => {
    setIsSessionExpired(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isLoading,
        isSessionExpired,
        login,
        logout,
        refreshSession,
        closeSessionExpiredModal,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

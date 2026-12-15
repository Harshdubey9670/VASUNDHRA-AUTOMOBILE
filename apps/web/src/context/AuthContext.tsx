import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { UserSummary } from '@autodesk/shared-types';
import type { LoginInput } from '@autodesk/validation';
import {
  getMeApi,
  loginApi,
  logoutApi,
  refreshApi,
  clearInMemoryAuthTokens,
  registerSessionExpiredHandler,
} from '../services/api';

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
      // Fetches user via HttpOnly access cookie; apiFetch transparently runs single-flight refresh if needed
      const currentUser = await getMeApi();
      setUser(currentUser);
      setIsSessionExpired(false);
    } catch {
      clearInMemoryAuthTokens();
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    registerSessionExpiredHandler(() => {
      setUser(null);
      setIsSessionExpired(true);
    });
    initAuth();
    return () => {
      registerSessionExpiredHandler(null);
    };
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
      clearInMemoryAuthTokens();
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

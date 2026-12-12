import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest, getStoredSession, setStoredSession } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [users, setUsers] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  async function selectPersona(userId) {
    const session = await apiRequest('/auth/session', {
      method: 'POST',
      body: { userId },
    });
    setStoredSession(session.token, session.user.id);
    setCurrentUser(session.user);
    return session.user;
  }

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const res = await apiRequest('/users');
        if (cancelled) return;
        const list = res.users || [];
        setUsers(list);

        const stored = getStoredSession();
        const preferred =
          list.find((u) => u.id === stored.userId) ||
          list.find((u) => u.id === 'user-int-1') ||
          list[0];

        if (preferred) {
          await selectPersona(preferred.id);
        }
      } catch (err) {
        console.error('Failed to bootstrap session:', err);
      } finally {
        if (!cancelled) setLoadingAuth(false);
      }
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AuthContext.Provider
      value={{
        users,
        currentUser,
        loadingAuth,
        selectPersona,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}

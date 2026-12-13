import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [store, setStore] = useState(null);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);

  async function refreshAuth() {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    try {
      const data = await api('/auth/me');
      setUser(data.user);
      setStore(data.store);
      setSettings(data.settings);
    } catch {
      setToken(null);
      setUser(null);
      setStore(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refreshAuth();
  }, []);

  async function login(email, password) {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    setToken(data.token);
    setUser(data.user);
    setStore(data.store);
    setSettings(data.settings);
    return data;
  }

  async function register(payload) {
    const data = await api('/auth/register', { method: 'POST', body: payload });
    setToken(data.token);
    setUser(data.user);
    setStore(data.store);
    setSettings(data.settings);
    return data;
  }

  async function demoLogin() {
    const data = await api('/demo/login', { method: 'POST' });
    setToken(data.token);
    setUser(data.user);
    setStore(data.store);
    setSettings(data.settings);
    return data;
  }

  function logout() {
    setToken(null);
    setUser(null);
    setStore(null);
    setSettings(null);
  }

  return (
    <AuthContext.Provider value={{ user, store, settings, loading, login, register, demoLogin, logout, refreshAuth }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';

export default function AuthPage() {
  const { login, register, demoLogin } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState('login');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    email: '',
    password: '',
    fullName: '',
    phone: '',
    storeName: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    gstin: '',
    dlNumber: '',
    resetCode: '',
    newPassword: '',
  });

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(form.email, form.password);
        navigate('/');
      } else if (mode === 'register') {
        await register(form);
        navigate('/');
      } else if (mode === 'forgot') {
        if (!form.resetCode) {
          const res = await api('/auth/forgot-password', { method: 'POST', body: { email: form.email } });
          setInfo(res.devResetCode ? `${res.message} (Code: ${res.devResetCode})` : res.message);
        } else {
          const res = await api('/auth/reset-password', {
            method: 'POST',
            body: { email: form.email, code: form.resetCode, newPassword: form.newPassword },
          });
          setInfo(res.message);
          setMode('login');
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDemo() {
    setError('');
    setBusy(true);
    try {
      await demoLogin();
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-screen bg-transparent text-[#111827] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="relative z-10 w-full max-w-5xl grid lg:grid-cols-2 gap-10 items-center"
      >
        <div className="space-y-6 p-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#F7FBFB] border border-[#DCE9EA] text-[#159B91] text-xs font-bold tracking-wide shadow-xs">
            <span className="w-2 h-2 rounded-full bg-[#159B91]" />
            Pharmacy Retail Operating System
          </div>

          <div>
            <h1 className="text-4xl sm:text-5xl font-extrabold text-[#111827] tracking-[0.14em] uppercase">
              KYSA
            </h1>
            <p className="text-xs text-[#52647A] font-bold mt-2 uppercase tracking-[0.2em]">
              Healthcare SaaS • Smart Pharmacy POS
            </p>
          </div>

          <p className="text-[#52647A] leading-relaxed text-sm sm:text-base max-w-md">
            Batch-wise FEFO inventory, barcode POS billing, GST tax invoices,
            automated expiry & low-stock alerts, wholesale purchases, and real-time Profit & Loss analytics.
          </p>

          <div className="p-5 rounded-3xl glass-panel space-y-3 max-w-md">
            <div>
              <p className="font-bold text-[#111827] text-sm">Demo Pharmacy Environment</p>
              <p className="text-xs text-[#52647A] mt-0.5">
                Pre-loaded with 20 Indian medicines, batches, 12 customers, purchases, and P&L analytics.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDemo}
              disabled={busy}
              className="w-full py-3 px-4 rounded-xl bg-[#159B91]/12 border border-[#159B91]/30 hover:bg-[#159B91]/20 text-[#159B91] font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              Launch Demo Pharmacy <ArrowRight className="w-5 h-5" strokeWidth={2.5} />
            </button>
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-6 sm:p-8">
          <div className="flex gap-1.5 p-1 rounded-xl bg-[#E7F4F4] border border-[#DCE9EA] mb-6 text-xs font-bold">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); setInfo(''); }}
              className={`flex-1 py-2.5 rounded-lg transition-colors ${
                mode === 'login' ? 'bg-white text-[#159B91] shadow-xs' : 'text-[#52647A] hover:text-[#111827]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(''); setInfo(''); }}
              className={`flex-1 py-2.5 rounded-lg transition-colors ${
                mode === 'register' ? 'bg-white text-[#159B91] shadow-xs' : 'text-[#52647A] hover:text-[#111827]'
              }`}
            >
              Register Store
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
          )}
          {info && (
            <div className="mb-4 p-3 rounded-xl bg-[#E7F4F4] border border-[#159B91]/30 text-[#159B91] text-sm">{info}</div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-[#52647A] mb-1">Medical Store Name *</label>
                  <input required value={form.storeName} onChange={set('storeName')} placeholder="e.g. Shree Sai Medicals" className="w-full border rounded-xl px-3.5 py-2.5 text-sm" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#52647A] mb-1">Owner Full Name *</label>
                    <input required value={form.fullName} onChange={set('fullName')} placeholder="Rajesh Sharma" className="w-full border rounded-xl px-3.5 py-2.5 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#52647A] mb-1">Contact Number</label>
                    <input value={form.phone} onChange={set('phone')} placeholder="+91 98..." className="w-full border rounded-xl px-3.5 py-2.5 text-sm" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#52647A] mb-1">GSTIN</label>
                    <input value={form.gstin} onChange={set('gstin')} placeholder="27AABCU9603R1ZM" className="w-full border rounded-xl px-3.5 py-2.5 text-sm uppercase" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#52647A] mb-1">Drug License (DL)</label>
                    <input value={form.dlNumber} onChange={set('dlNumber')} placeholder="MH-PZ4-123456" className="w-full border rounded-xl px-3.5 py-2.5 text-sm" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#52647A] mb-1">Store Address</label>
                  <input value={form.address} onChange={set('address')} placeholder="Shop No, Road, City" className="w-full border rounded-xl px-3.5 py-2.5 text-sm" />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#52647A] mb-1">Email Address *</label>
              <input type="email" required value={form.email} onChange={set('email')} placeholder="owner@pharmacy.in" className="w-full border rounded-xl px-3.5 py-2.5 text-sm" />
            </div>

            {mode !== 'forgot' && (
              <div>
                <label className="block text-xs font-semibold text-[#52647A] mb-1">Password *</label>
                <input type="password" required minLength={6} value={form.password} onChange={set('password')} placeholder="••••••••" className="w-full border rounded-xl px-3.5 py-2.5 text-sm" />
              </div>
            )}

            {mode === 'forgot' && info && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-[#52647A] mb-1">Reset OTP Code</label>
                  <input value={form.resetCode} onChange={set('resetCode')} placeholder="6-digit code" className="w-full border rounded-xl px-3.5 py-2.5 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#52647A] mb-1">New Password</label>
                  <input type="password" minLength={6} value={form.newPassword} onChange={set('newPassword')} placeholder="New password" className="w-full border rounded-xl px-3.5 py-2.5 text-sm" />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 rounded-xl bg-[#159B91] hover:bg-[#20A99D] text-white font-bold text-sm shadow-md shadow-[#159B91]/20 transition-all disabled:opacity-60"
            >
              {busy ? 'Please wait...' : mode === 'login' ? 'Sign In to Store' : mode === 'register' ? 'Create Pharmacy Account' : form.resetCode ? 'Reset Password' : 'Send Reset Code'}
            </button>

            {mode === 'login' && (
              <div className="text-center pt-1">
                <button type="button" onClick={() => setMode('forgot')} className="text-xs text-[#159B91] hover:underline font-semibold">
                  Forgot password?
                </button>
              </div>
            )}
            {mode === 'forgot' && (
              <div className="text-center pt-1">
                <button type="button" onClick={() => setMode('login')} className="text-xs text-[#52647A] hover:text-[#111827]">
                  Back to Sign In
                </button>
              </div>
            )}
          </form>
        </div>
      </motion.div>
    </div>
  );
}

import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { KeyRound, Mail, Eye, EyeOff, AlertCircle, ArrowRight, ArrowLeft, ShieldCheck, Inbox, Briefcase, Users, Landmark } from 'lucide-react';
import { AmsBrandLogo } from '../../components/admin/AmsBrandLogo';
import './AdminLogin.css';
import { api } from '../../lib/apiClient';
import { authenticateAdmin, cacheAdminSession } from '../../lib/adminAuth';
import { useLanguage } from '../../lib/LanguageContext';
import { Button } from '../../components/ui/Button';

export const AdminLogin: React.FC = () => {
  const { language } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaRecoveryMode, setMfaRecoveryMode] = useState(false);
  const [trustDevice, setTrustDevice] = useState(true);
  const [mfaCode, setMfaCode] = useState('');
  const [theme] = useState<'light' | 'dark'>(() => {
    try { return window.localStorage.getItem('kapitech_ams_theme_v2') === 'dark' ? 'dark' : 'light'; }
    catch { return 'light'; }
  });
  const mfaInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const searchParams = new URLSearchParams(location.search);
  const redirectUrl = searchParams.get('redirect') || '/admin/dashboard';

  useEffect(() => {
    let mounted = true;
    api.auth.me().then((res) => {
      if (mounted && res.success && res.data?.success) {
        navigate(redirectUrl, { replace: true });
      }
    }).catch(() => {});
    return () => { mounted = false; };
  }, [navigate, redirectUrl]);

  useEffect(() => {
    const root = document.documentElement;
    const previous = root.dataset.theme;
    root.dataset.theme = theme;
    return () => {
      if (previous === undefined) delete root.dataset.theme;
      else root.dataset.theme = previous;
    };
  }, [theme]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!identifier.trim() || !password) {
      setErrorMessage(language === 'id'
        ? 'Username/email dan password wajib diisi.'
        : 'Username/email and password are required.');
      return;
    }

    setLoading(true);
    try {
      const result = await authenticateAdmin(identifier, password, rememberMe);
      if (result.success && result.requiresMfa) {
        setMfaRequired(true);
        setMfaCode('');
        return;
      }
      if (result.success) {
        navigate(redirectUrl, { replace: true });
      } else {
        setErrorMessage(result.error || (language === 'id' ? 'Autentikasi gagal.' : 'Authentication failed.'));
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error
        ? err.message
        : (language === 'id' ? 'Terjadi kendala saat login.' : 'Unable to sign in.'));
    } finally {
      setLoading(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const normalizedCode = mfaCode.trim().toUpperCase();
    if (mfaRecoveryMode ? normalizedCode.length < 12 : !/^\d{6}$/.test(normalizedCode)) {
      setErrorMessage(mfaRecoveryMode
        ? (language === 'id' ? 'Masukkan recovery code yang valid.' : 'Enter a valid recovery code.')
        : (language === 'id' ? 'Masukkan kode MFA 6 digit.' : 'Enter the 6-digit MFA code.'));
      return;
    }

    setLoading(true);
    try {
      const result = await api.auth.mfaVerify(normalizedCode, trustDevice);
      if (result.success && result.data?.success && result.data.user) {
        cacheAdminSession(result.data.user, rememberMe);
        window.dispatchEvent(new Event('kapitech_auth_state_changed'));
        navigate(redirectUrl, { replace: true });
      } else {
        setErrorMessage(result.error || (language === 'id' ? 'Kode MFA tidak valid.' : 'Invalid MFA code.'));
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : (language === 'id' ? 'Verifikasi MFA gagal.' : 'MFA verification failed.'));
    } finally {
      setLoading(false);
    }
  };

  const handleBackToPassword = () => {
    setMfaRequired(false);
    setMfaRecoveryMode(false);
    setMfaCode('');
    setErrorMessage(null);
  };

  const mfaEnabledNotice = searchParams.get('mfaEnabled') === '1';

  return (
    <div data-kapi-admin="true" data-theme={theme} className="ams-shell ams-login-page">
      <div className="ams-login-layout">
        <section className="ams-login-main" aria-labelledby="ams-login-heading">
          <header className="ams-login-brand">
            <AmsBrandLogo className="h-8 w-10" />
            <div className="ams-login-brand-name"><strong>KAPITECH</strong><span>AMS</span></div>
          </header>

          <main className="ams-login-content">
            <div className="ams-login-content-inner">
              <div className="ams-login-intro">
                <div className="ams-login-kicker">
                  <span className="ams-login-kicker-dot" aria-hidden="true"/>
                  {language === 'id' ? 'Ruang kerja internal' : 'Internal workspace'}
                </div>
                <h1 id="ams-login-heading">
                  {mfaRequired
                    ? (language === 'id' ? 'Verifikasi identitas Anda' : 'Verify your identity')
                    : (language === 'id' ? 'Masuk ke akun Anda' : 'Sign in to your workspace')}
                </h1>
                <p>{mfaRequired
                  ? (language === 'id' ? 'Masukkan kode autentikasi untuk melanjutkan.' : 'Enter your authentication code to continue.')
                  : (language === 'id' ? 'Gunakan akun Kapitech Anda untuk melanjutkan.' : 'Use your Kapitech account to continue.')}</p>
              </div>
              {mfaEnabledNotice && (
                <div className="ams-login-notice ams-login-notice--success">
                  <ShieldCheck size={16} className="mt-0.5 shrink-0" />
                  <span>{language === 'id' ? 'MFA berhasil diaktifkan. Silakan login ulang untuk melanjutkan.' : 'MFA is enabled. Sign in again to continue.'}</span>
                </div>
              )}

              {errorMessage && (
                <div role="alert" aria-live="polite" className="ams-login-notice ams-login-notice--error">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {!mfaRequired ? (
                <form onSubmit={handleSubmit} data-login-form="true" className="ams-login-form">
                  <div>
                    <label htmlFor="admin-identifier" className="ams-login-label">
                      {language === 'id' ? 'Username atau email' : 'Username or email'}
                    </label>
                    <div className="relative">
                      <Mail size={16} className="ams-login-field-icon" />
                      <input
                        id="admin-identifier"
                        name="username"
                        type="text"
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        required
                        autoFocus
                        disabled={loading}
                        value={identifier}
                        onChange={(e) => { setIdentifier(e.target.value); if (errorMessage) setErrorMessage(null); }}
                        className="ams-login-input pl-10 pr-4"
                        placeholder={language === 'id' ? 'nama pengguna atau email' : 'you@company.com'}
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="admin-password" className="ams-login-label">
                      Password
                    </label>
                    <div className="relative">
                      <KeyRound size={16} className="ams-login-field-icon" />
                      <input
                        id="admin-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        disabled={loading}
                        value={password}
                        onChange={(e) => { setPassword(e.target.value); if (errorMessage) setErrorMessage(null); }}
                        className="ams-login-input pl-10 pr-12"
                        placeholder="••••••••"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setShowPassword((current) => !current)}
                        className="ams-login-password-toggle"
                        disabled={loading}
                        aria-label={showPassword ? (language === 'id' ? 'Sembunyikan password' : 'Hide password') : (language === 'id' ? 'Tampilkan password' : 'Show password')}
                      >
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </Button>
                    </div>
                  </div>

                  <label className="ams-login-check">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-line accent-accent"
                    />
                    {language === 'id' ? 'Pertahankan sesi di perangkat ini' : 'Keep me signed in on this device'}
                  </label>

                  <button
                    type="submit"
                    disabled={loading}
                    aria-busy={loading}
                    className="ams-login-submit"
                  >
                    {loading
                      ? (language === 'id' ? 'Memverifikasi…' : 'Verifying…')
                      : (language === 'id' ? 'Masuk' : 'Sign In')}
                    {!loading && <ArrowRight size={15} aria-hidden="true" />}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleMfaSubmit} data-login-form="true" className="ams-login-form">
                  <div className="ams-login-mfa-note">
                    <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                      <ShieldCheck size={18} className="text-accent-text" />
                      {language === 'id' ? 'Verifikasi MFA diperlukan' : 'MFA verification required'}
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-muted">
                      {mfaRecoveryMode
                        ? (language === 'id' ? 'Masukkan salah satu recovery code yang Anda simpan saat MFA diaktifkan. Kode yang berhasil digunakan akan langsung tidak dapat digunakan lagi.' : 'Enter one of the recovery codes saved when MFA was enabled. A successfully used code is immediately invalidated.')
                        : (language === 'id' ? 'Buka aplikasi authenticator Anda dan masukkan kode TOTP 6 digit untuk menyelesaikan login.' : 'Open your authenticator app and enter the 6-digit TOTP code to complete sign-in.')}
                    </p>
                  </div>



                  <div>
                    <label htmlFor={mfaRecoveryMode ? 'mfa-recovery-code' : 'mfa-code-1'} className="ams-login-label">
                      {mfaRecoveryMode ? 'Recovery code' : (language === 'id' ? 'Kode TOTP' : 'TOTP code')}
                    </label>
                    {mfaRecoveryMode ? (
                      <input
                        id="mfa-recovery-code"
                        type="text"
                        inputMode="text"
                        autoComplete="off"
                        maxLength={128}
                        required
                        autoFocus
                        disabled={loading}
                        value={mfaCode}
                        onChange={(e) => setMfaCode(e.target.value.toUpperCase().slice(0, 128))}
                        className="ams-login-input px-3 text-center font-mono tracking-wide"
                        placeholder="XXXX-XXXX-XXXX"
                      />
                    ) : (
                      <div className="ams-login-otp-grid" role="group" aria-label="6-digit TOTP code">
                        {Array.from({ length: 6 }, (_, index) => (
                          <input
                            key={index}
                            ref={(el) => { mfaInputRefs.current[index] = el; }}
                            type="text"
                            inputMode="numeric"
                            autoComplete={index === 0 ? 'one-time-code' : 'off'}
                            maxLength={1}
                            required
                            disabled={loading}
                            id={index === 0 ? 'mfa-code-1' : undefined}
                            autoFocus={index === 0}
                            value={mfaCode[index] && mfaCode[index] !== '_' ? mfaCode[index] : ''}
                            aria-label={`TOTP digit ${index + 1}`}
                            onChange={(e) => {
                              const digit = e.target.value.replace(/\D/g, '').slice(-1);
                              const next = (mfaCode || '______').padEnd(6, '_').slice(0, 6).split('');
                              next[index] = digit || '_';
                              setMfaCode(next.join(''));
                              if (digit && index < 5) mfaInputRefs.current[index + 1]?.focus();
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Backspace' && (!mfaCode[index] || mfaCode[index] === '_') && index > 0) mfaInputRefs.current[index - 1]?.focus();
                              if (e.key === 'ArrowLeft' && index > 0) mfaInputRefs.current[index - 1]?.focus();
                              if (e.key === 'ArrowRight' && index < 5) mfaInputRefs.current[index + 1]?.focus();
                            }}
                            onPaste={(e) => {
                              e.preventDefault();
                              const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                              setMfaCode(pasted);
                              requestAnimationFrame(() => mfaInputRefs.current[Math.min(pasted.length, 5)]?.focus());
                            }}
                            className="ams-login-input ams-login-otp-digit px-2 text-center font-medium tabular-nums"
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <label className="ams-login-check">
                    <input
                      type="checkbox"
                      checked={trustDevice}
                      onChange={(e) => setTrustDevice(e.target.checked)}
                      className="rounded border-line accent-accent"
                    />
                    {language === 'id' ? 'Percayai perangkat ini selama 30 hari' : 'Trust this device for 30 days'}
                  </label>

                  <button
                    type="submit"
                    disabled={loading || (mfaRecoveryMode ? mfaCode.trim().length < 12 : !/^\d{6}$/.test(mfaCode))}
                    aria-busy={loading}
                    className="ams-login-submit"
                  >
                    {loading
                      ? (language === 'id' ? 'Memverifikasi…' : 'Verifying…')
                      : (language === 'id' ? 'Verifikasi & Masuk' : 'Verify & Sign In')}
                    {!loading && <ArrowRight size={15} aria-hidden="true" />}
                  </button>

                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setMfaRecoveryMode((current) => !current);
                      setMfaCode('');
                      setErrorMessage(null);
                    }}
                    disabled={loading}
                    className="ams-login-secondary w-full"
                  >
                    {mfaRecoveryMode ? (language === 'id' ? 'Gunakan kode authenticator' : 'Use authenticator code') : (language === 'id' ? 'Gunakan recovery code' : 'Use recovery code')}
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    onClick={handleBackToPassword}
                    disabled={loading}
                    icon={<ArrowLeft size={14} />}
                    className="ams-login-secondary w-full"
                  >
                    {language === 'id' ? 'Kembali ke login password' : 'Back to password sign-in'}
                  </Button>
                </form>
              )}


              <p className="ams-login-help">{language === 'id'
                ? 'Butuh bantuan masuk? Hubungi administrator workspace Anda.'
                : 'Need help signing in? Contact your workspace administrator.'}</p>
            </div>
          </main>

          <footer className="ams-login-footer">
            <span>© 2026 Kapitech Agency</span>
            <span className="ams-login-footer-secure"><ShieldCheck size={14} aria-hidden="true"/>{language === 'id' ? 'Akses internal' : 'Internal access'}</span>
          </footer>
        </section>

        <aside className="ams-login-brand-panel" aria-labelledby="ams-login-panel-title">
          <div className="ams-login-panel-header">
            <span>{language === 'id' ? 'Sistem manajemen agency' : 'Agency management system'}</span>
            <span className="ams-login-panel-code">KAPITECH / AMS</span>
          </div>
          <div className="ams-login-motif" aria-hidden="true">
            <div className="ams-login-motif-grid"/>
            <div className="ams-login-motif-ring ams-login-motif-ring--outer"/>
            <div className="ams-login-motif-ring ams-login-motif-ring--inner"/>
            <div className="ams-login-motif-mark"><AmsBrandLogo className="h-16 w-24"/></div>
            <div className="ams-login-motif-chip ams-login-motif-chip--inbox"><Inbox size={20}/><span>Inbox</span></div>
            <div className="ams-login-motif-chip ams-login-motif-chip--projects"><Briefcase size={20}/><span>Projects</span></div>
            <div className="ams-login-motif-chip ams-login-motif-chip--clients"><Users size={20}/><span>Clients</span></div>
            <div className="ams-login-motif-chip ams-login-motif-chip--finance"><Landmark size={20}/><span>Finance</span></div>
          </div>
          <div className="ams-login-panel-copy">
            <p className="ams-login-panel-eyebrow">KAPITECH AGENCY</p>
            <h2 id="ams-login-panel-title">{language === 'id' ? 'Satu ruang kerja untuk semua operasional Kapitech.' : 'One workspace for Kapitech operations.'}</h2>
            <p>{language === 'id'
              ? 'Kelola proyek, klien, keuangan, dan tim dalam satu sistem.'
              : 'Bring projects, clients, finance, and team operations together.'}</p>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default AdminLogin;

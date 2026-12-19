import React, { useState } from 'react';
import { KeyRound, Lock, LogIn, ShieldCheck, UserPlus, X } from 'lucide-react';
import {
  hasLocalAdminConfigured,
  isFirebaseAuthEnabled,
  loginWithEmailPassword,
  loginWithGoogle,
  PRIMARY_ADMIN_EMAIL,
  PRIMARY_ADMIN_NAME,
  registerAccount,
} from '../lib/authService';
import type { UserAccount } from '../types/legal';

interface AuthModalProps {
  onSuccess: (user: UserAccount) => void;
  onClose: () => void;
}

type AuthTab = 'login' | 'register' | 'activate-admin';

export const AuthModal: React.FC<AuthModalProps> = ({ onSuccess, onClose }) => {
  const firebaseActive = isFirebaseAuthEnabled();
  const needsAdminBootstrap = !firebaseActive && !hasLocalAdminConfigured();

  const [tab, setTab] = useState<AuthTab>(needsAdminBootstrap ? 'activate-admin' : 'login');
  const [name, setName] = useState(needsAdminBootstrap ? PRIMARY_ADMIN_NAME : '');
  const [email, setEmail] = useState(needsAdminBootstrap ? PRIMARY_ADMIN_EMAIL : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setError(null);
    setPassword('');
    setConfirmPassword('');
    if (next === 'activate-admin') {
      setName(PRIMARY_ADMIN_NAME);
      setEmail(PRIMARY_ADMIN_EMAIL);
    } else if (next === 'register') {
      setName('');
      setEmail('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (tab === 'register' || tab === 'activate-admin') {
      if (password !== confirmPassword) {
        setError('Las contraseñas no coinciden.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await registerAccount({
          name: tab === 'activate-admin' ? PRIMARY_ADMIN_NAME : name,
          email: tab === 'activate-admin' ? PRIMARY_ADMIN_EMAIL : email,
          password,
        });
        if (!res.ok || !res.user) {
          setError(res.error || 'No se pudo completar el registro.');
          return;
        }
        onSuccess(res.user);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await loginWithEmailPassword({ email, password });
      if (!res.ok || !res.user) {
        setError(res.error || 'Credenciales inválidas.');
        return;
      }
      onSuccess(res.user);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await loginWithGoogle();
      if (!res.ok || !res.user) {
        setError(res.error || 'No se pudo iniciar sesión con Google.');
        return;
      }
      onSuccess(res.user);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card" style={{ maxWidth: 490 }}>
        <div className="modal-header">
          <div>
            <span className="eyebrow">
              Acceso Seguro E²FS · {firebaseActive ? 'Firebase Auth' : 'Autenticación Local SHA-256'}
            </span>
            <h2 id="auth-modal-heading">
              {tab === 'activate-admin'
                ? 'Activar Cuenta de Administrador'
                : tab === 'register'
                  ? 'Crear Cuenta de Usuario'
                  : 'Iniciar Sesión en tu Cuenta'}
            </h2>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        <div className="preset-chips" role="tablist" aria-label="Modo de acceso">
          {needsAdminBootstrap && (
            <button
              id="auth-tab-admin"
              type="button"
              className={`preset-chip ${tab === 'activate-admin' ? 'active' : ''}`}
              onClick={() => switchTab('activate-admin')}
            >
              <ShieldCheck size={13} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
              Activar Admin
            </button>
          )}
          <button
            id="auth-tab-login"
            type="button"
            className={`preset-chip ${tab === 'login' ? 'active' : ''}`}
            onClick={() => switchTab('login')}
          >
            <LogIn size={13} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
            Iniciar Sesión
          </button>
          <button
            id="auth-tab-register"
            type="button"
            className={`preset-chip ${tab === 'register' ? 'active' : ''}`}
            onClick={() => switchTab('register')}
          >
            <UserPlus size={13} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
            Crear Cuenta
          </button>
        </div>

        {tab === 'activate-admin' && (
          <div className="legal-notice-bar" style={{ marginBottom: '1rem' }}>
            <strong>Primer acceso del Titular:</strong> Define tu contraseña privada para la cuenta
            de Administrador (<strong>{PRIMARY_ADMIN_EMAIL}</strong>). Todas las cuentas que se
            registren después quedarán pendientes hasta que tú las apruebes.
          </div>
        )}

        {tab === 'register' && (
          <div className="legal-notice-bar" style={{ marginBottom: '1rem' }}>
            Las cuentas nuevas se crean como <strong>Colaborador / Auxiliar</strong> en estado{' '}
            <em>pendiente de aprobación</em> por el Administrador titular para proteger la
            confidencialidad de los expedientes.
          </div>
        )}

        <form onSubmit={handleSubmit} className="form-grid-2" noValidate>
          {(tab === 'register' || tab === 'activate-admin') && (
            <div className="field-group span-2">
              <label htmlFor="auth-name">Nombre Completo *</label>
              <input
                id="auth-name"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={tab === 'activate-admin'}
                placeholder="Nombre completo del usuario"
                autoComplete="name"
              />
            </div>
          )}

          <div className="field-group span-2">
            <label htmlFor="auth-email">Correo Electrónico *</label>
            <input
              id="auth-email"
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={tab === 'activate-admin'}
              placeholder="correo@dominio.com"
              autoComplete="email"
            />
          </div>

          <div className="field-group span-2">
            <label htmlFor="auth-password">Contraseña * (mínimo 8 caracteres)</label>
            <input
              id="auth-password"
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
            />
          </div>

          {(tab === 'register' || tab === 'activate-admin') && (
            <div className="field-group span-2">
              <label htmlFor="auth-password-confirm">Confirmar Contraseña *</label>
              <input
                id="auth-password-confirm"
                type="password"
                className="input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repita su contraseña"
                autoComplete="new-password"
              />
            </div>
          )}

          {error && (
            <div className="field-error span-2" role="alert">
              {error}
            </div>
          )}

          <div className="span-2" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <button
              id="btn-auth-submit"
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
              style={{ width: '100%' }}
            >
              {tab === 'activate-admin' ? (
                <>
                  <KeyRound size={15} />
                  {submitting ? 'Activando...' : 'Activar Cuenta de Administrador'}
                </>
              ) : tab === 'register' ? (
                <>
                  <UserPlus size={15} />
                  {submitting ? 'Registrando...' : 'Registrar Mi Cuenta'}
                </>
              ) : (
                <>
                  <Lock size={15} />
                  {submitting ? 'Verificando...' : 'Entrar a mi Cuenta'}
                </>
              )}
            </button>

            {firebaseActive && (
              <button
                id="btn-auth-google"
                type="button"
                className="btn btn-secondary"
                disabled={submitting}
                onClick={handleGoogleSignIn}
                style={{ width: '100%' }}
              >
                Continuar con Google
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

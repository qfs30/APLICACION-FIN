import React, { useState } from 'react';
import { CheckCircle2, ShieldCheck, Trash2, UserPlus, XCircle } from 'lucide-react';
import {
  adminCreateCollaborator,
  adminDeleteUser,
  adminUpdateUser,
  getRoleLabel,
  isFirebaseAuthEnabled,
  isPrimaryAdminEmail,
} from '../lib/authService';
import type { UserAccount, UserRole } from '../types/legal';

interface AdminUsersPanelProps {
  users: UserAccount[];
  currentUser: UserAccount;
  onRefreshUsers: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export const AdminUsersPanel: React.FC<AdminUsersPanelProps> = ({
  users,
  currentUser,
  onRefreshUsers,
  onNotify,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('abogado');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const firebaseMode = isFirebaseAuthEnabled();

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await adminCreateCollaborator({ name, email, password, role });
    if (!res.ok) {
      setError(res.error || 'No se pudo crear el colaborador.');
      return;
    }
    setName('');
    setEmail('');
    setPassword('');
    await onRefreshUsers();
    onNotify(`Cuenta de ${res.user?.name} creada y activada.`);
  };

  const handleToggleActive = async (target: UserAccount) => {
    setBusyId(target.id);
    try {
      const res = await adminUpdateUser(target.id, { active: !target.active });
      if (!res.ok) {
        onNotify(res.error || 'No se pudo actualizar el estado.');
        return;
      }
      await onRefreshUsers();
      onNotify(
        !target.active
          ? `Acceso aprobado para ${target.name}.`
          : `Acceso suspendido para ${target.name}.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRoleChange = async (target: UserAccount, nextRole: UserRole) => {
    setBusyId(target.id);
    try {
      const res = await adminUpdateUser(target.id, { role: nextRole });
      if (!res.ok) {
        onNotify(res.error || 'No se pudo cambiar el rol.');
        return;
      }
      await onRefreshUsers();
      onNotify(`Rol de ${target.name} actualizado a ${getRoleLabel(nextRole)}.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (target: UserAccount) => {
    setBusyId(target.id);
    try {
      const res = await adminDeleteUser(target.id);
      if (!res.ok) {
        onNotify(res.error || 'No se pudo eliminar la cuenta.');
        return;
      }
      await onRefreshUsers();
      onNotify(`Cuenta de ${target.name} eliminada.`);
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = users.filter((u) => !u.active).length;

  return (
    <section className="sheet-panel" aria-labelledby="admin-users-heading">
      <div className="section-header">
        <div>
          <span className="eyebrow">Panel Exclusivo de Administrador · E²FS</span>
          <h2 id="admin-users-heading">
            Control de Cuentas, Aprobaciones y Roles ({users.length})
          </h2>
        </div>
        <span className={`badge ${pendingCount > 0 ? 'badge-warn' : 'badge-ok'}`}>
          <ShieldCheck size={13} />
          {pendingCount > 0
            ? `${pendingCount} cuenta${pendingCount === 1 ? '' : 's'} pendiente${pendingCount === 1 ? '' : 's'}`
            : 'Sin solicitudes pendientes'}
        </span>
      </div>

      {!firebaseMode ? (
        <form
          onSubmit={handleCreate}
          className="form-grid-2"
          style={{
            padding: '1rem',
            background: 'var(--bg-canvas)',
            border: '1px solid var(--line-subtle)',
            borderRadius: 'var(--radius-sm)',
            marginBottom: '1.35rem',
          }}
        >
          <div className="span-2">
            <strong style={{ fontSize: '0.9rem' }}>
              <UserPlus size={14} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Dar de alta nueva cuenta de colaborador (pre-aprobada)
            </strong>
          </div>

          <div className="field-group">
            <label htmlFor="adm-new-name">Nombre Completo</label>
            <input
              id="adm-new-name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre del abogado o auxiliar"
            />
          </div>

          <div className="field-group">
            <label htmlFor="adm-new-email">Correo Electrónico</label>
            <input
              id="adm-new-email"
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="colaborador@dominio.com"
            />
          </div>

          <div className="field-group">
            <label htmlFor="adm-new-pass">Contraseña Inicial (mín. 8 caracteres)</label>
            <input
              id="adm-new-pass"
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>

          <div className="field-group">
            <label htmlFor="adm-new-role">Rol Asignado</label>
            <select
              id="adm-new-role"
              className="select"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
            >
              <option value="abogado">Abogado / Colaborador</option>
              <option value="auxiliar">Auxiliar Documental</option>
              <option value="admin">Administrador</option>
            </select>
          </div>

          {error && <div className="field-error span-2">{error}</div>}

          <div className="span-2" style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button id="btn-admin-create-user" type="submit" className="btn btn-primary btn-sm">
              <UserPlus size={14} />
              Crear Cuenta Activa
            </button>
          </div>
        </form>
      ) : (
        <div className="legal-notice-bar">
          <strong>Modo Firebase Auth activo:</strong> Cada colaborador crea su cuenta desde
          &ldquo;Iniciar Sesión → Crear Cuenta&rdquo; o con Google; aquí apruebas su acceso y
          asignas su rol en tiempo real.
        </div>
      )}

      <div className="table-wrap">
        <table className="ledger-table">
          <thead>
            <tr>
              <th>Usuario</th>
              <th>Correo Electrónico</th>
              <th>Rol</th>
              <th>Estado</th>
              <th>Acciones de Administrador</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const isPrimary = isPrimaryAdminEmail(u.email);
              const isSelf = u.id === currentUser.id;
              return (
                <tr key={u.id}>
                  <td style={{ fontWeight: 600 }}>
                    {u.name}{' '}
                    {isPrimary && <span className="badge badge-bronze">Titular</span>}
                  </td>
                  <td className="mono">{u.email}</td>
                  <td>
                    <select
                      className="select"
                      style={{ padding: '0.35rem 0.55rem', fontSize: '0.8rem', minWidth: 165 }}
                      value={u.role}
                      disabled={isPrimary || busyId === u.id}
                      onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                      aria-label={`Rol de ${u.name}`}
                    >
                      <option value="admin">Administrador</option>
                      <option value="abogado">Abogado / Colaborador</option>
                      <option value="auxiliar">Auxiliar Documental</option>
                    </select>
                  </td>
                  <td>
                    <span className={`badge ${u.active ? 'badge-ok' : 'badge-warn'}`}>
                      {u.active ? 'Activo' : 'Pendiente de aprobación'}
                    </span>
                  </td>
                  <td>
                    {isPrimary || isSelf ? (
                      <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                        Cuenta protegida
                      </span>
                    ) : (
                      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${u.active ? 'btn-secondary' : 'btn-primary'}`}
                          disabled={busyId === u.id}
                          onClick={() => handleToggleActive(u)}
                        >
                          {u.active ? (
                            <>
                              <XCircle size={13} />
                              Suspender
                            </>
                          ) : (
                            <>
                              <CheckCircle2 size={13} />
                              Aprobar
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={busyId === u.id}
                          onClick={() => handleDelete(u)}
                          title="Eliminar cuenta"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};

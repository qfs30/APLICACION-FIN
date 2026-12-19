import React, { useEffect, useState } from 'react';
import { Clock, Database, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import {
  getEnvOrSavedFirebaseConfig,
  saveFirebaseRuntimeConfig,
  type FirebaseRuntimeConfig,
} from '../lib/firebaseBridge';
import {
  computeFileSha256,
  formatLocalISODate,
  validateCase,
  validateClient,
  validateDocument,
  validateHearing,
  validateTask,
} from '../lib/legalEngine';
import type {
  CaseStatus,
  Client,
  DocumentType,
  Hearing,
  LegalCase,
  LegalDocument,
  LegalMatter,
  LegalTask,
  StaffMember,
  TaskPriority,
  TaskStatus,
} from '../types/legal';

/* 1. MODAL CLIENTE (P1: Nombre + al menos teléfono o email obligatorio) */
export const ClientModal: React.FC<{
  initialClient?: Client | null;
  activeStaffName: string;
  onSave: (client: Client) => void;
  onClose: () => void;
}> = ({ initialClient, activeStaffName, onSave, onClose }) => {
  const [nombreCompleto, setNombreCompleto] = useState(initialClient?.nombreCompleto ?? '');
  const [documentoIdentificacion, setDocumentoIdentificacion] = useState(
    initialClient?.documentoIdentificacion ?? ''
  );
  const [telefono, setTelefono] = useState(initialClient?.telefono ?? '');
  const [email, setEmail] = useState(initialClient?.email ?? '');
  const [domicilio, setDomicilio] = useState(initialClient?.domicilio ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateClient({
      nombreCompleto,
      documentoIdentificacion,
      telefono,
      email,
      domicilio,
    });
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    const now = formatLocalISODate();
    onSave({
      id: initialClient?.id ?? `cli-${Date.now()}`,
      nombreCompleto: nombreCompleto.trim(),
      documentoIdentificacion: documentoIdentificacion.trim(),
      telefono: telefono.trim(),
      email: email.trim(),
      domicilio: domicilio.trim(),
      createdAt: initialClient?.createdAt ?? now,
      updatedAt: now,
      createdBy: initialClient?.createdBy ?? activeStaffName,
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-cli-h">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <span className="eyebrow">Módulo P1 · Directorio de Clientes</span>
            <h2 id="modal-cli-h">{initialClient ? 'Editar Cliente' : 'Registrar Nuevo Cliente'}</h2>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="form-grid-2" noValidate>
          <div className="field-group span-2">
            <label htmlFor="cli-nombre">Nombre Completo o Razón Social *</label>
            <input
              id="cli-nombre"
              className="input"
              value={nombreCompleto}
              onChange={(e) => setNombreCompleto(e.target.value)}
              placeholder="Nombre completo o razón social del cliente"
            />
            {errors.nombreCompleto && <span className="field-error">{errors.nombreCompleto}</span>}
          </div>

          <div className="field-group">
            <label htmlFor="cli-doc">RFC / CURP / Identificación Oficial</label>
            <input
              id="cli-doc"
              className="input"
              value={documentoIdentificacion}
              onChange={(e) => setDocumentoIdentificacion(e.target.value)}
              placeholder="RFC, CURP o número de identificación"
            />
          </div>

          <div className="field-group">
            <label htmlFor="cli-tel">Teléfono de Contacto (Móvil / WhatsApp) *</label>
            <input
              id="cli-tel"
              className="input"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              placeholder="Teléfono a 10 dígitos"
            />
            {errors.telefono && <span className="field-error">{errors.telefono}</span>}
          </div>

          <div className="field-group span-2">
            <label htmlFor="cli-email">Correo Electrónico *</label>
            <input
              id="cli-email"
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="correo@dominio.com"
            />
            {errors.email && <span className="field-error">{errors.email}</span>}
            {errors.contacto && <span className="field-error">{errors.contacto}</span>}
          </div>

          <div className="field-group span-2">
            <label htmlFor="cli-domicilio">Domicilio</label>
            <input
              id="cli-domicilio"
              className="input"
              value={domicilio}
              onChange={(e) => setDomicilio(e.target.value)}
              placeholder="Calle, número, colonia, municipio y estado"
            />
          </div>

          <div
            className="span-2"
            style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: 8 }}
          >
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button id="btn-save-client" type="submit" className="btn btn-primary">
              Guardar Cliente
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 2. MODAL EXPEDIENTE CON CRONÓMETRO EN VIVO (< 3 MINUTOS META MVP) */
export const CaseModal: React.FC<{
  clients: Client[];
  staffMembers: StaffMember[];
  nextCaseNumber: string;
  preselectedClientId?: string;
  activeStaffName: string;
  onSave: (legalCase: LegalCase) => void;
  onQuickCreateClient: () => void;
  onClose: () => void;
}> = ({
  clients,
  staffMembers,
  nextCaseNumber,
  preselectedClientId,
  activeStaffName,
  onSave,
  onQuickCreateClient,
  onClose,
}) => {
  const [openedAt] = useState<number>(() => Date.now());
  const [elapsedSec, setElapsedSec] = useState<number>(0);

  const [clienteId, setClienteId] = useState<string>(preselectedClientId || clients[0]?.id || '');
  const [caratula, setCaratula] = useState<string>('');
  const [numeroInterno, setNumeroInterno] = useState<string>(nextCaseNumber);
  const [expedienteJudicial, setExpedienteJudicial] = useState<string>('');
  const [materia, setMateria] = useState<LegalMatter>('Inmobiliario');
  const [juzgado, setJuzgado] = useState<string>('');
  const [estado, setEstado] = useState<CaseStatus>('Activo');
  const [responsable, setResponsable] = useState<string>(activeStaffName);
  const [fechaAlta, setFechaAlta] = useState<string>(formatLocalISODate());
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSec(Math.max(1, Math.round((Date.now() - openedAt) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [openedAt]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateCase({
      clienteId,
      caratula,
      numeroInterno,
      estado,
      responsable,
      fechaAlta,
      materia,
    });
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    const finalSeconds = Math.max(4, Math.round((Date.now() - openedAt) / 1000));
    const now = formatLocalISODate();
    onSave({
      id: `exp-${Date.now()}`,
      clienteId,
      caratula: caratula.trim(),
      numeroInterno: numeroInterno.trim(),
      expedienteJudicial: expedienteJudicial.trim(),
      materia,
      juzgado: juzgado.trim(),
      estado,
      responsable,
      fechaAlta,
      tiempoAltaSegundos: finalSeconds,
      publicShareToken: `VERIF-E2FS-${Math.floor(100000 + Math.random() * 899999)}`,
      createdAt: now,
      updatedAt: now,
      createdBy: activeStaffName,
    });
  };

  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const ss = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-exp-h">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <span className="eyebrow">Módulo P1 · Apertura de Expediente Preventivo</span>
            <h2 id="modal-exp-h">Nuevo Expediente / Trámite E²FS</h2>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="timer-banner">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
            <Clock size={15} />
            Cronómetro de Alta MVP: <span className="mono">{mm}:{ss}</span>
          </span>
          <span className={`badge ${elapsedSec <= 180 ? 'badge-ok' : 'badge-warn'}`}>
            {elapsedSec <= 180 ? 'Dentro de meta (< 3:00 min)' : 'Superó 3:00 min'}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="form-grid-2" noValidate>
          <div className="field-group span-2">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="exp-cliente">Cliente Titular *</label>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onQuickCreateClient}
              >
                + Registrar nuevo cliente
              </button>
            </div>
            <select
              id="exp-cliente"
              className="select"
              value={clienteId}
              onChange={(e) => setClienteId(e.target.value)}
            >
              <option value="">
                {clients.length === 0
                  ? 'Primero registra un cliente...'
                  : 'Seleccione un cliente...'}
              </option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombreCompleto} ({c.documentoIdentificacion || c.telefono || c.email})
                </option>
              ))}
            </select>
            {errors.clienteId && <span className="field-error">{errors.clienteId}</span>}
          </div>

          <div className="field-group span-2">
            <label htmlFor="exp-caratula">Carátula / Asunto Preventivo o Documental *</label>
            <input
              id="exp-caratula"
              className="input"
              value={caratula}
              onChange={(e) => setCaratula(e.target.value)}
              placeholder="Descripción del contrato, trámite o regularización"
            />
            {errors.caratula && <span className="field-error">{errors.caratula}</span>}
          </div>

          <div className="field-group">
            <label htmlFor="exp-num-interno">Número Interno E²FS *</label>
            <input
              id="exp-num-interno"
              className="input mono"
              value={numeroInterno}
              onChange={(e) => setNumeroInterno(e.target.value)}
            />
            {errors.numeroInterno && <span className="field-error">{errors.numeroInterno}</span>}
          </div>

          <div className="field-group">
            <label htmlFor="exp-num-jud">Folio Catastral / Registral / Notarial (Opcional)</label>
            <input
              id="exp-num-jud"
              className="input mono"
              value={expedienteJudicial}
              onChange={(e) => setExpedienteJudicial(e.target.value)}
              placeholder="Folio de dependencia o escritura"
            />
          </div>

          <div className="field-group">
            <label htmlFor="exp-materia">Área de Gestión *</label>
            <select
              id="exp-materia"
              className="select"
              value={materia}
              onChange={(e) => setMateria(e.target.value as LegalMatter)}
            >
              {[
                'Inmobiliario',
                'Notarial',
                'Corporativo',
                'Civil',
                'Familiar',
                'Laboral',
                'Administrativo',
                'Mercantil',
              ].map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="exp-estado">Estado Inicial *</label>
            <select
              id="exp-estado"
              className="select"
              value={estado}
              onChange={(e) => setEstado(e.target.value as CaseStatus)}
            >
              {['Activo', 'En trámite', 'Suspendido', 'Concluido'].map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group span-2">
            <label htmlFor="exp-juzgado">Dependencia, Registro o Notaría Coordinada</label>
            <input
              id="exp-juzgado"
              className="input"
              value={juzgado}
              onChange={(e) => setJuzgado(e.target.value)}
              placeholder="INSEJUPY, Catastro Municipal, Notaría Pública o dependencia"
            />
          </div>

          <div className="field-group">
            <label htmlFor="exp-responsable">Responsable Asignado *</label>
            <select
              id="exp-responsable"
              className="select"
              value={responsable}
              onChange={(e) => setResponsable(e.target.value)}
            >
              {staffMembers.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name} ({s.roleLabel})
                </option>
              ))}
            </select>
            {errors.responsable && <span className="field-error">{errors.responsable}</span>}
          </div>

          <div className="field-group">
            <label htmlFor="exp-fecha">Fecha de Alta *</label>
            <input
              id="exp-fecha"
              type="date"
              className="input"
              value={fechaAlta}
              onChange={(e) => setFechaAlta(e.target.value)}
            />
            {errors.fechaAlta && <span className="field-error">{errors.fechaAlta}</span>}
          </div>

          <div
            className="span-2"
            style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: 8 }}
          >
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button id="btn-save-case" type="submit" className="btn btn-primary">
              Guardar Expediente
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 3. MODAL CITAS, FIRMAS NOTARIALES Y COMPARECENCIAS ADMINISTRATIVAS (P1) */
export const HearingModal: React.FC<{
  cases: LegalCase[];
  staffMembers: StaffMember[];
  preselectedCaseId?: string;
  activeStaffName: string;
  onSave: (hearing: Hearing) => void;
  onClose: () => void;
}> = ({ cases, staffMembers, preselectedCaseId, activeStaffName, onSave, onClose }) => {
  const [expedienteId, setExpedienteId] = useState(preselectedCaseId || cases[0]?.id || '');
  const [tipo, setTipo] = useState('');
  const [fecha, setFecha] = useState(formatLocalISODate());
  const [hora, setHora] = useState('10:00');
  const [lugarModalidad, setLugarModalidad] = useState('');
  const [responsable, setResponsable] = useState(activeStaffName);
  const [notas, setNotas] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateHearing({
      expedienteId,
      tipo,
      fecha,
      hora,
      lugarModalidad,
      responsable,
    });
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    const now = formatLocalISODate();
    onSave({
      id: `aud-${Date.now()}`,
      expedienteId,
      tipo: tipo.trim(),
      fecha,
      hora,
      lugarModalidad: lugarModalidad.trim(),
      responsable,
      revisadaAntesVencimiento: true,
      notas: notas.trim(),
      createdAt: now,
      updatedAt: now,
      createdBy: activeStaffName,
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-aud-h">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <span className="eyebrow">Módulo P1 · Agenda de Gestiones y Citas</span>
            <h2 id="modal-aud-h">Programar Cita o Comparecencia</h2>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="form-grid-2" noValidate>
          <div className="field-group span-2">
            <label htmlFor="aud-exp">Expediente Asociado *</label>
            <select
              id="aud-exp"
              className="select"
              value={expedienteId}
              onChange={(e) => setExpedienteId(e.target.value)}
            >
              <option value="">
                {cases.length === 0 ? 'Primero crea un expediente...' : 'Seleccione un expediente...'}
              </option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.numeroInterno} — {c.caratula}
                </option>
              ))}
            </select>
            {errors.expedienteId && <span className="field-error">{errors.expedienteId}</span>}
          </div>

          <div className="field-group span-2">
            <label htmlFor="aud-tipo">Tipo de Cita, Firma o Comparecencia *</label>
            <input
              id="aud-tipo"
              className="input"
              value={tipo}
              onChange={(e) => setTipo(e.target.value)}
              placeholder="Ej. Firma en notaría, videollamada o trámite en ventanilla"
            />
            {errors.tipo && <span className="field-error">{errors.tipo}</span>}
          </div>

          <div className="field-group">
            <label htmlFor="aud-fecha">Fecha *</label>
            <input
              id="aud-fecha"
              type="date"
              className="input"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
            {errors.fecha && <span className="field-error">{errors.fecha}</span>}
          </div>

          <div className="field-group">
            <label htmlFor="aud-hora">Hora *</label>
            <input
              id="aud-hora"
              type="time"
              className="input"
              value={hora}
              onChange={(e) => setHora(e.target.value)}
            />
            {errors.hora && <span className="field-error">{errors.hora}</span>}
          </div>

          <div className="field-group span-2">
            <label htmlFor="aud-lugar">Sede o Modalidad (Presencial / Videoconferencia) *</label>
            <input
              id="aud-lugar"
              className="input"
              value={lugarModalidad}
              onChange={(e) => setLugarModalidad(e.target.value)}
              placeholder="Ubicación presencial o plataforma de videollamada"
            />
            {errors.lugarModalidad && <span className="field-error">{errors.lugarModalidad}</span>}
          </div>

          <div className="field-group span-2">
            <label htmlFor="aud-resp">Responsable Asignado *</label>
            <select
              id="aud-resp"
              className="select"
              value={responsable}
              onChange={(e) => setResponsable(e.target.value)}
            >
              {staffMembers.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name} ({s.roleLabel})
                </option>
              ))}
            </select>
          </div>

          <div className="field-group span-2">
            <label htmlFor="aud-notas">Requisitos / Documentos a Llevar</label>
            <input
              id="aud-notas"
              className="input"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Notas internas de preparación"
            />
          </div>

          <div
            className="span-2"
            style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: 8 }}
          >
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button id="btn-save-hearing" type="submit" className="btn btn-primary">
              Registrar Cita
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 4. MODAL DOCUMENTO CON CERTIFICACIÓN CRIPTOGRÁFICA SHA-256 (P2) */
export const DocumentModal: React.FC<{
  cases: LegalCase[];
  staffMembers: StaffMember[];
  preselectedCaseId?: string;
  activeStaffName: string;
  onSave: (docRecord: LegalDocument) => void;
  onClose: () => void;
}> = ({ cases, staffMembers, preselectedCaseId, activeStaffName, onSave, onClose }) => {
  const [expedienteId, setExpedienteId] = useState(preselectedCaseId || cases[0]?.id || '');
  const [tipo, setTipo] = useState<DocumentType>('Contrato / Convenio');
  const [fecha, setFecha] = useState(formatLocalISODate());
  const [descripcion, setDescripcion] = useState('');
  const [responsableCarga, setResponsableCarga] = useState(activeStaffName);
  const [nombreArchivo, setNombreArchivo] = useState('');
  const [tamanoBytes, setTamanoBytes] = useState(0);
  const [sha256, setSha256] = useState('');
  const [urlReferencia, setUrlReferencia] = useState('');
  const [hashing, setHashing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNombreArchivo(file.name);
    setTamanoBytes(file.size);
    if (!descripcion.trim()) {
      setDescripcion(`Archivo integrado: ${file.name}`);
    }
    setHashing(true);
    try {
      const digest = await computeFileSha256(file);
      setSha256(digest);
    } finally {
      setHashing(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateDocument({
      expedienteId,
      tipo,
      fecha,
      descripcion,
      responsableCarga,
    });
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    const now = formatLocalISODate();
    onSave({
      id: `doc-${Date.now()}`,
      expedienteId,
      tipo,
      fecha,
      descripcion: descripcion.trim(),
      responsableCarga,
      nombreArchivo,
      tamanoBytes,
      sha256,
      urlReferencia: urlReferencia.trim(),
      createdAt: now,
      updatedAt: now,
      createdBy: activeStaffName,
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-doc-h">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <span className="eyebrow">Módulo P2 · Control Documental Certificado</span>
            <h2 id="modal-doc-h">Registrar Documento en Expediente</h2>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="form-grid-2" noValidate>
          <div className="field-group span-2">
            <label htmlFor="doc-exp">Expediente *</label>
            <select
              id="doc-exp"
              className="select"
              value={expedienteId}
              onChange={(e) => setExpedienteId(e.target.value)}
            >
              <option value="">
                {cases.length === 0 ? 'Primero crea un expediente...' : 'Seleccione un expediente...'}
              </option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.numeroInterno} — {c.caratula}
                </option>
              ))}
            </select>
            {errors.expedienteId && <span className="field-error">{errors.expedienteId}</span>}
          </div>

          <div className="field-group">
            <label htmlFor="doc-tipo">Tipo de Documento *</label>
            <select
              id="doc-tipo"
              className="select"
              value={tipo}
              onChange={(e) => setTipo(e.target.value as DocumentType)}
            >
              {[
                'Contrato / Convenio',
                'Gestión Notarial / Escritura',
                'Cédula / Plano Catastral (INSEJUPY)',
                'Apostilla / Legalización',
                'Permiso de Viaje para Menores',
                'Compliance / Laboral Preventivo',
                'Acta / Documento Corporativo',
                'Dictamen Jurídico Preventivo',
              ].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="doc-fecha">Fecha del Documento *</label>
            <input
              id="doc-fecha"
              type="date"
              className="input"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </div>

          <div className="field-group span-2">
            <label htmlFor="doc-file">
              Seleccionar Archivo Local (genera huella criptográfica SHA-256 en tu dispositivo)
            </label>
            <label
              htmlFor="doc-file"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                padding: '0.75rem 1rem',
                border: '1px dashed var(--line-strong)',
                borderRadius: 'var(--radius-sm)',
                cursor: 'pointer',
                background: 'var(--bg-canvas)',
              }}
            >
              <Upload size={16} />
              <span>
                {nombreArchivo
                  ? `${nombreArchivo} (${Math.round(tamanoBytes / 1024)} KB)`
                  : 'Elegir PDF, DOCX o imagen...'}
              </span>
            </label>
            <input
              id="doc-file"
              type="file"
              style={{ display: 'none' }}
              onChange={handleFilePicked}
            />
            {hashing && <span style={{ fontSize: '0.76rem' }}>Calculando SHA-256...</span>}
            {sha256 && (
              <div
                className="mono"
                style={{
                  fontSize: '0.73rem',
                  color: 'var(--status-ok)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  wordBreak: 'break-all',
                }}
              >
                <ShieldCheck size={14} />
                SHA-256: {sha256}
              </div>
            )}
          </div>

          <div className="field-group span-2">
            <label htmlFor="doc-desc">Descripción / Síntesis del Documento *</label>
            <input
              id="doc-desc"
              className="input"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Descripción breve del documento o constancia"
            />
            {errors.descripcion && <span className="field-error">{errors.descripcion}</span>}
          </div>

          <div className="field-group">
            <label htmlFor="doc-resp">Responsable de Carga *</label>
            <select
              id="doc-resp"
              className="select"
              value={responsableCarga}
              onChange={(e) => setResponsableCarga(e.target.value)}
            >
              {staffMembers.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name} ({s.roleLabel})
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="doc-url">Folio o Liga en Repositorio (Opcional)</label>
            <input
              id="doc-url"
              className="input"
              value={urlReferencia}
              onChange={(e) => setUrlReferencia(e.target.value)}
              placeholder="https://drive.google.com/..."
            />
          </div>

          <div
            className="span-2"
            style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: 8 }}
          >
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button id="btn-save-document" type="submit" className="btn btn-primary">
              Integrar al Expediente
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 5. MODAL TAREA / PLAZO ADMINISTRATIVO (P2) */
export const TaskModal: React.FC<{
  cases: LegalCase[];
  clients: Client[];
  staffMembers: StaffMember[];
  preselectedCaseId?: string;
  prefilledTitle?: string;
  prefilledDeadline?: string;
  activeStaffName: string;
  onSave: (task: LegalTask) => void;
  onClose: () => void;
}> = ({
  cases,
  clients,
  staffMembers,
  preselectedCaseId,
  prefilledTitle,
  prefilledDeadline,
  activeStaffName,
  onSave,
  onClose,
}) => {
  const [vinculoTipo, setVinculoTipo] = useState<'expediente' | 'cliente'>(
    cases.length > 0 ? 'expediente' : 'cliente'
  );
  const [vinculoId, setVinculoId] = useState(
    preselectedCaseId || (cases.length > 0 ? cases[0]?.id : clients[0]?.id) || ''
  );
  const [titulo, setTitulo] = useState(prefilledTitle ?? '');
  const [responsable, setResponsable] = useState(activeStaffName);
  const [fechaLimite, setFechaLimite] = useState(prefilledDeadline || formatLocalISODate());
  const [estado, setEstado] = useState<TaskStatus>('Pendiente');
  const [prioridad, setPrioridad] = useState<TaskPriority>('Alta');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleTypeSwitch = (nextType: 'expediente' | 'cliente') => {
    setVinculoTipo(nextType);
    setVinculoId(nextType === 'expediente' ? cases[0]?.id || '' : clients[0]?.id || '');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateTask({
      vinculoTipo,
      vinculoId,
      titulo,
      responsable,
      fechaLimite,
      estado,
      prioridad,
    });
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    const now = formatLocalISODate();
    onSave({
      id: `tsk-${Date.now()}`,
      vinculoTipo,
      vinculoId,
      titulo: titulo.trim(),
      responsable,
      fechaLimite,
      estado,
      prioridad,
      revisadaAntesVencimiento: true,
      createdAt: now,
      updatedAt: now,
      createdBy: activeStaffName,
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-tsk-h">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <span className="eyebrow">Módulo P2 · Control de Términos y Tareas</span>
            <h2 id="modal-tsk-h">Nueva Tarea o Vencimiento</h2>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="form-grid-2" noValidate>
          <div className="field-group">
            <label htmlFor="tsk-vtipo">Vincular a *</label>
            <select
              id="tsk-vtipo"
              className="select"
              value={vinculoTipo}
              onChange={(e) => handleTypeSwitch(e.target.value as 'expediente' | 'cliente')}
            >
              <option value="expediente">Expediente / Trámite</option>
              <option value="cliente">Cliente Directo</option>
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="tsk-vid">
              {vinculoTipo === 'expediente' ? 'Expediente *' : 'Cliente *'}
            </label>
            <select
              id="tsk-vid"
              className="select"
              value={vinculoId}
              onChange={(e) => setVinculoId(e.target.value)}
            >
              <option value="">Seleccione...</option>
              {vinculoTipo === 'expediente'
                ? cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.numeroInterno} — {c.caratula}
                    </option>
                  ))
                : clients.map((cl) => (
                    <option key={cl.id} value={cl.id}>
                      {cl.nombreCompleto}
                    </option>
                  ))}
            </select>
            {errors.vinculoId && <span className="field-error">{errors.vinculoId}</span>}
          </div>

          <div className="field-group span-2">
            <label htmlFor="tsk-titulo">Descripción de la Gestión o Plazo *</label>
            <input
              id="tsk-titulo"
              className="input"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Descripción clara de la gestión a cumplir"
            />
            {errors.titulo && <span className="field-error">{errors.titulo}</span>}
          </div>

          <div className="field-group">
            <label htmlFor="tsk-fecha">Fecha Límite *</label>
            <input
              id="tsk-fecha"
              type="date"
              className="input"
              value={fechaLimite}
              onChange={(e) => setFechaLimite(e.target.value)}
            />
            {errors.fechaLimite && <span className="field-error">{errors.fechaLimite}</span>}
          </div>

          <div className="field-group">
            <label htmlFor="tsk-prio">Prioridad *</label>
            <select
              id="tsk-prio"
              className="select"
              value={prioridad}
              onChange={(e) => setPrioridad(e.target.value as TaskPriority)}
            >
              <option value="Alta">Alta (Plazo Crítico)</option>
              <option value="Media">Media</option>
              <option value="Baja">Baja</option>
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="tsk-resp">Responsable *</label>
            <select
              id="tsk-resp"
              className="select"
              value={responsable}
              onChange={(e) => setResponsable(e.target.value)}
            >
              {staffMembers.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name} ({s.roleLabel})
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="tsk-estado">Estado *</label>
            <select
              id="tsk-estado"
              className="select"
              value={estado}
              onChange={(e) => setEstado(e.target.value as TaskStatus)}
            >
              <option value="Pendiente">Pendiente</option>
              <option value="En progreso">En progreso</option>
              <option value="Completada">Completada</option>
            </select>
          </div>

          <div
            className="span-2"
            style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: 8 }}
          >
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button id="btn-save-task" type="submit" className="btn btn-primary">
              Guardar Tarea
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* 6. MODAL CONECTOR CLOUD FIRESTORE & RESPALDO JSON (SOLO ADMIN) */
export const CloudConfigModal: React.FC<{
  onExportJson: () => void;
  onClearLocalData: () => void;
  onConfigSaved: () => void;
  onClose: () => void;
}> = ({ onExportJson, onClearLocalData, onConfigSaved, onClose }) => {
  const existing = getEnvOrSavedFirebaseConfig();
  const [projectId, setProjectId] = useState(existing?.projectId ?? '');
  const [apiKey, setApiKey] = useState(existing?.apiKey ?? '');
  const [authDomain, setAuthDomain] = useState(existing?.authDomain ?? '');
  const [confirmClear, setConfirmClear] = useState(false);

  const handleSaveCloud = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId.trim() || !apiKey.trim()) {
      saveFirebaseRuntimeConfig(null);
      onConfigSaved();
      return;
    }
    const cfg: FirebaseRuntimeConfig = {
      projectId: projectId.trim(),
      apiKey: apiKey.trim(),
      authDomain: authDomain.trim() || `${projectId.trim()}.firebaseapp.com`,
    };
    saveFirebaseRuntimeConfig(cfg);
    onConfigSaved();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-cld-h">
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <span className="eyebrow">Solo Administrador · Firebase Auth + Cloud Firestore</span>
            <h2 id="modal-cld-h">Sincronización en la Nube y Respaldo</h2>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)', marginBottom: '1rem' }}>
          Sin Firebase conectado, las cuentas y expedientes se guardan de forma privada en este
          dispositivo. Al ingresar las credenciales de tu proyecto de Firebase (con{' '}
          <span className="mono">Authentication</span> y <span className="mono">firestore.rules</span>{' '}
          activos), cada colaborador inicia sesión desde su propio equipo o celular y tú administras
          sus permisos en tiempo real.
        </p>

        <form onSubmit={handleSaveCloud} className="form-grid-2">
          <div className="field-group">
            <label htmlFor="fb-project">Firebase Project ID</label>
            <input
              id="fb-project"
              className="input mono"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              placeholder="tu-proyecto-firebase"
            />
          </div>
          <div className="field-group">
            <label htmlFor="fb-domain">Auth Domain</label>
            <input
              id="fb-domain"
              className="input mono"
              value={authDomain}
              onChange={(e) => setAuthDomain(e.target.value)}
              placeholder="tu-proyecto-firebase.firebaseapp.com"
            />
          </div>
          <div className="field-group span-2">
            <label htmlFor="fb-apikey">Firebase Web API Key</label>
            <input
              id="fb-apikey"
              className="input mono"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIzaSy..."
            />
          </div>

          <div
            className="span-2"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.6rem',
              paddingTop: '0.65rem',
              borderTop: '1px solid var(--line-subtle)',
            }}
          >
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onExportJson}>
                Exportar Respaldo JSON
              </button>
              {!confirmClear ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setConfirmClear(true)}
                >
                  <Trash2 size={13} />
                  Vaciar Datos Locales
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    onClearLocalData();
                    setConfirmClear(false);
                  }}
                >
                  Confirmar Vaciar Todo
                </button>
              )}
            </div>

            <button type="submit" className="btn btn-primary btn-sm">
              <Database size={14} />
              Guardar Configuración
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

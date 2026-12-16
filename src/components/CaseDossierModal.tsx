import React from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  Plus,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import {
  buildHearingICS,
  buildWhatsAppClientReport,
  formatHumanDateMX,
  getTaskComputedBucket,
} from '../lib/legalEngine';
import type {
  CaseStatus,
  Client,
  Hearing,
  LegalCase,
  LegalDocument,
  LegalTask,
} from '../types/legal';

interface CaseDossierModalProps {
  legalCase: LegalCase;
  client: Client | undefined;
  hearings: Hearing[];
  documents: LegalDocument[];
  tasks: LegalTask[];
  todayISO: string;
  onClose: () => void;
  onChangeStatus: (caseId: string, newStatus: CaseStatus) => void;
  onToggleTaskComplete: (taskId: string) => void;
  onOpenNewHearing: (caseId: string) => void;
  onOpenNewDocument: (caseId: string) => void;
  onOpenNewTask: (caseId: string) => void;
  onNotify: (msg: string) => void;
}

const CASE_STATUSES: CaseStatus[] = [
  'Activo',
  'En trámite',
  'En sentencia',
  'Suspendido',
  'Concluido',
];

export const CaseDossierModal: React.FC<CaseDossierModalProps> = ({
  legalCase,
  client,
  hearings,
  documents,
  tasks,
  todayISO,
  onClose,
  onChangeStatus,
  onToggleTaskComplete,
  onOpenNewHearing,
  onOpenNewDocument,
  onOpenNewTask,
  onNotify,
}) => {
  const sortedHearings = [...hearings].sort((a, b) => a.fecha.localeCompare(b.fecha));
  const nextHearing = sortedHearings.find((h) => h.fecha >= todayISO);
  const pendingTasks = tasks.filter((t) => t.estado !== 'Completada');

  const executiveText = buildWhatsAppClientReport({
    legalCase,
    client,
    nextHearing,
    pendingTasksCount: pendingTasks.length,
    documentsCount: documents.length,
  });

  const handleSendWhatsAppToClient = () => {
    const cleanDigits = (client?.telefono || '').replace(/\D/g, '');
    const phoneParam = cleanDigits.length >= 10 ? cleanDigits : '';
    const url = phoneParam
      ? `https://wa.me/${phoneParam}?text=${encodeURIComponent(executiveText)}`
      : `https://wa.me/?text=${encodeURIComponent(executiveText)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleCopyReport = async () => {
    try {
      await navigator.clipboard.writeText(executiveText);
      onNotify('Reporte ejecutivo del expediente copiado para enviar al cliente.');
    } catch {
      onNotify('No fue posible acceder al portapapeles.');
    }
  };

  const handleDownloadICS = (hearing: Hearing) => {
    const ics = buildHearingICS(hearing, legalCase, client);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${legalCase.numeroInterno}_${hearing.fecha}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Archivo de calendario (.ics) descargado.');
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dossier-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card dossier-wide">
        <div className="modal-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <span className="eyebrow">{legalCase.numeroInterno}</span>
              {legalCase.expedienteJudicial && (
                <span className="badge badge-neutral mono">
                  Folio / Trámite: {legalCase.expedienteJudicial}
                </span>
              )}
              <span className="badge badge-bronze">{legalCase.materia}</span>
              <span className="badge badge-ok">
                Alta registrada en {legalCase.tiempoAltaSegundos}s
              </span>
            </div>
            <h2 id="dossier-modal-title" style={{ fontSize: '1.55rem', marginTop: '0.35rem' }}>
              {legalCase.caratula}
            </h2>
          </div>

          <button
            id="btn-close-dossier"
            type="button"
            className="btn btn-ghost no-print"
            onClick={onClose}
            aria-label="Cerrar ficha de expediente"
          >
            <X size={18} />
          </button>
        </div>

        {/* Metadatos Consolidados del Expediente y Cliente */}
        <div className="dossier-meta-grid">
          <div>
            <span className="eyebrow">Cliente Vinculado</span>
            <p style={{ fontWeight: 600, marginTop: '0.2rem' }}>
              {client?.nombreCompleto ?? 'Sin cliente'}
            </p>
            <p style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
              {client?.documentoIdentificacion} · {client?.telefono || client?.email}
            </p>
          </div>

          <div>
            <span className="eyebrow">Dependencia / Notaría y Responsable</span>
            <p style={{ fontWeight: 600, marginTop: '0.2rem' }}>
              {legalCase.juzgado || 'Gestión Interna E²FS'}
            </p>
            <p style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
              Responsable: {legalCase.responsable} · Alta: {formatHumanDateMX(legalCase.fechaAlta)}
            </p>
          </div>

          <div>
            <label
              htmlFor="dossier-status-select"
              className="eyebrow"
              style={{ display: 'block', marginBottom: '0.3rem' }}
            >
              Estado del Trámite
            </label>
            <select
              id="dossier-status-select"
              className="select"
              value={legalCase.estado}
              onChange={(e) => onChangeStatus(legalCase.id, e.target.value as CaseStatus)}
            >
              {CASE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Barra de Comunicación Ejecutiva con el Cliente (Viralidad B2C/B2B) */}
        <div
          className="no-print"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            padding: '0.85rem 1rem',
            background: 'var(--accent-bronze-tint)',
            borderRadius: 'var(--radius-sm)',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ fontSize: '0.83rem' }}>
            <strong>Ficha Ejecutiva para el Cliente:</strong> envíe el estatus actualizado con
            sello E²FS · Servicios Legales Fleites Serrano sin exponer notas internas.
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button
              id="btn-dossier-whatsapp"
              type="button"
              className="btn btn-whatsapp btn-sm"
              onClick={handleSendWhatsAppToClient}
            >
              <Share2 size={14} />
              Enviar a Cliente por WhatsApp
            </button>
            <button
              id="btn-dossier-copy"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleCopyReport}
            >
              <Copy size={14} />
              Copiar Resumen
            </button>
            <button
              id="btn-dossier-print"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => window.print()}
            >
              <Printer size={14} />
              Imprimir / PDF
            </button>
          </div>
        </div>

        {/* Vista Unificada 360°: Citas + Documentos + Tareas en la misma ficha */}
        <div className="dossier-columns">
          {/* Columna 1: Citas y Comparecencias */}
          <div className="dossier-subpanel">
            <h4>
              <span>Citas y Gestiones ({hearings.length})</span>
              <button
                id="btn-dossier-add-hearing"
                type="button"
                className="btn btn-secondary btn-sm no-print"
                onClick={() => onOpenNewHearing(legalCase.id)}
              >
                <Plus size={13} />
                Agendar
              </button>
            </h4>
            {sortedHearings.length === 0 ? (
              <p style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                No hay citas o comparecencias programadas en este expediente.
              </p>
            ) : (
              sortedHearings.map((h) => (
                <div
                  key={h.id}
                  style={{
                    padding: '0.65rem 0',
                    borderBottom: '1px solid var(--line-subtle)',
                    fontSize: '0.83rem',
                  }}
                >
                  <div style={{ fontWeight: 600 }}>{h.tipo}</div>
                  <div style={{ color: 'var(--ink-secondary)', marginTop: '0.15rem' }}>
                    {formatHumanDateMX(h.fecha)} · {h.hora} hrs
                  </div>
                  <div style={{ color: 'var(--ink-muted)', fontSize: '0.77rem' }}>
                    {h.lugarModalidad}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm no-print"
                    style={{ marginTop: '0.25rem', paddingLeft: 0 }}
                    onClick={() => handleDownloadICS(h)}
                  >
                    <CalendarPlus size={13} />
                    Descargar .ics
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Columna 2: Documentos */}
          <div className="dossier-subpanel">
            <h4>
              <span>Documentos ({documents.length})</span>
              <button
                id="btn-dossier-add-doc"
                type="button"
                className="btn btn-secondary btn-sm no-print"
                onClick={() => onOpenNewDocument(legalCase.id)}
              >
                <Plus size={13} />
                Cargar
              </button>
            </h4>
            {documents.length === 0 ? (
              <p style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                Sin documentos registrados aún.
              </p>
            ) : (
              documents.map((docItem) => (
                <div
                  key={docItem.id}
                  style={{
                    padding: '0.65rem 0',
                    borderBottom: '1px solid var(--line-subtle)',
                    fontSize: '0.83rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                    <span className="badge badge-neutral">{docItem.tipo}</span>
                    <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
                      {docItem.fecha}
                    </span>
                  </div>
                  <p style={{ marginTop: '0.3rem', fontWeight: 500 }}>{docItem.descripcion}</p>
                  <div
                    style={{
                      fontSize: '0.74rem',
                      color: 'var(--ink-muted)',
                      marginTop: '0.2rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <FileCheck2 size={12} />
                    <span>Cargó: {docItem.responsableCarga}</span>
                    {docItem.sha256 && (
                      <span className="mono" title={`SHA-256: ${docItem.sha256}`}>
                        · SHA256:{docItem.sha256.slice(0, 10)}…
                      </span>
                    )}
                    {docItem.nombreArchivo && (
                      <span className="mono">
                        <Download size={11} style={{ verticalAlign: 'middle' }} />{' '}
                        {docItem.nombreArchivo}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Columna 3: Tareas */}
          <div className="dossier-subpanel">
            <h4>
              <span>Tareas ({tasks.length})</span>
              <button
                id="btn-dossier-add-task"
                type="button"
                className="btn btn-secondary btn-sm no-print"
                onClick={() => onOpenNewTask(legalCase.id)}
              >
                <Plus size={13} />
                Nueva
              </button>
            </h4>
            {tasks.length === 0 ? (
              <p style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                Sin tareas asociadas a este expediente.
              </p>
            ) : (
              tasks.map((t) => {
                const bucket = getTaskComputedBucket(t, todayISO);
                const badgeClass =
                  bucket === 'Vencida'
                    ? 'badge-critical'
                    : bucket === 'Completada'
                      ? 'badge-ok'
                      : 'badge-warn';
                return (
                  <div
                    key={t.id}
                    style={{
                      padding: '0.65rem 0',
                      borderBottom: '1px solid var(--line-subtle)',
                      fontSize: '0.83rem',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <span className={`badge ${badgeClass}`}>{bucket}</span>
                      <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                        Límite: {t.fechaLimite}
                      </span>
                    </div>
                    <p
                      style={{
                        marginTop: '0.3rem',
                        fontWeight: 500,
                        textDecoration: bucket === 'Completada' ? 'line-through' : 'none',
                      }}
                    >
                      {t.titulo}
                    </p>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginTop: '0.3rem',
                      }}
                    >
                      <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                        {t.responsable} · Prioridad {t.prioridad}
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm no-print"
                        onClick={() => onToggleTaskComplete(t.id)}
                      >
                        <CheckCircle2 size={13} />
                        {t.estado === 'Completada' ? 'Reabrir' : 'Completar'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

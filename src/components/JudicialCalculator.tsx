import React, { useMemo, useState } from 'react';
import { CalendarClock, Check, Copy, FilePlus2, Scale, Share2 } from 'lucide-react';
import {
  calculateMexicanJudicialDeadline,
  formatHumanDateMX,
  formatLocalISODate,
} from '../lib/legalEngine';
import type { DeadlineDayType, SurtimientoRegime } from '../types/legal';

interface PresetOption {
  id: string;
  label: string;
  dias: number;
  regimen: SurtimientoRegime;
  tipoDias: DeadlineDayType;
}

const JUDICIAL_PRESETS: PresetOption[] = [
  {
    id: 'amparo-15',
    label: 'Demanda de Amparo (15 días · Art. 17 LA)',
    dias: 15,
    regimen: 'dia_siguiente',
    tipoDias: 'habiles_judiciales',
  },
  {
    id: 'revision-10',
    label: 'Recurso de Revisión Amparo (10 días · Art. 86 LA)',
    dias: 10,
    regimen: 'dia_siguiente',
    tipoDias: 'habiles_judiciales',
  },
  {
    id: 'cnpcf-15',
    label: 'Contestación Civil / Familiar CNPCF (15 días)',
    dias: 15,
    regimen: 'dia_siguiente',
    tipoDias: 'habiles_judiciales',
  },
  {
    id: 'mercantil-8',
    label: 'Ejecutivo Mercantil Contestación (8 días · C.Com)',
    dias: 8,
    regimen: 'dia_siguiente',
    tipoDias: 'habiles_judiciales',
  },
  {
    id: 'vista-3',
    label: 'Desahogo de Vista / Prevención (3 días)',
    dias: 3,
    regimen: 'dia_siguiente',
    tipoDias: 'habiles_judiciales',
  },
  {
    id: 'laboral-mismo',
    label: 'Notificación Electrónica / Laboral LFT (Surte mismo día)',
    dias: 5,
    regimen: 'mismo_dia',
    tipoDias: 'habiles_judiciales',
  },
];

interface JudicialCalculatorProps {
  onConvertDeadlineToTask?: (payload: {
    titulo: string;
    fechaLimite: string;
  }) => void;
  onNotify?: (msg: string) => void;
}

export const JudicialCalculator: React.FC<JudicialCalculatorProps> = ({
  onConvertDeadlineToTask,
  onNotify,
}) => {
  const [selectedPreset, setSelectedPreset] = useState<string>('amparo-15');
  const [fechaNotificacion, setFechaNotificacion] = useState<string>(formatLocalISODate());
  const [diasTermino, setDiasTermino] = useState<number>(15);
  const [regimenSurtimiento, setRegimenSurtimiento] =
    useState<SurtimientoRegime>('dia_siguiente');
  const [tipoDias, setTipoDias] = useState<DeadlineDayType>('habiles_judiciales');
  const [materiaLabel, setMateriaLabel] = useState<string>(
    'Demanda de Amparo (15 días · Art. 17 LA)'
  );
  const [copied, setCopied] = useState(false);

  const applyPreset = (preset: PresetOption) => {
    setSelectedPreset(preset.id);
    setDiasTermino(preset.dias);
    setRegimenSurtimiento(preset.regimen);
    setTipoDias(preset.tipoDias);
    setMateriaLabel(preset.label);
  };

  const result = useMemo(
    () =>
      calculateMexicanJudicialDeadline({
        fechaNotificacion,
        diasTermino,
        regimenSurtimiento,
        tipoDias,
        materiaLabel,
      }),
    [fechaNotificacion, diasTermino, regimenSurtimiento, tipoDias, materiaLabel]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(result.whatsappShareText);
      setCopied(true);
      onNotify?.('Cédula de cómputo procesal copiada al portapapeles.');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      onNotify?.('Copie manualmente el resumen generado.');
    }
  };

  const handleWhatsAppShare = () => {
    const url = `https://wa.me/?text=${encodeURIComponent(result.whatsappShareText)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <section
      id="calculadora-procesal"
      className="calculator-section"
      aria-labelledby="calc-heading"
    >
      <div className="section-header">
        <div>
          <span className="eyebrow">Herramienta Jurídica Abierta · México</span>
          <h2 id="calc-heading">
            Calculadora Procesal de Términos y Plazos Judiciales
          </h2>
        </div>
        <p style={{ color: 'var(--ink-muted)', fontSize: '0.85rem', maxWidth: '46ch' }}>
          Descuenta automáticamente sábados, domingos y días inhábiles oficiales (Art. 19 Ley
          de Amparo y Art. 74 LFT). Compartible por WhatsApp en un clic.
        </p>
      </div>

      <div className="preset-chips" role="group" aria-label="Supuestos procesales frecuentes">
        {JUDICIAL_PRESETS.map((preset) => (
          <button
            key={preset.id}
            id={`preset-${preset.id}`}
            type="button"
            className={`preset-chip ${selectedPreset === preset.id ? 'active' : ''}`}
            onClick={() => applyPreset(preset)}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="calc-grid">
        <div className="form-grid-2">
          <div className="field-group span-2">
            <label htmlFor="calc-materia-label">Actuación o Trámite a Computar</label>
            <input
              id="calc-materia-label"
              type="text"
              className="input"
              value={materiaLabel}
              onChange={(e) => {
                setMateriaLabel(e.target.value);
                setSelectedPreset('custom');
              }}
              placeholder="Ej. Contestación de demanda ejecutiva mercantil"
            />
          </div>

          <div className="field-group">
            <label htmlFor="calc-fecha-notificacion">Fecha de Notificación / Emplazamiento</label>
            <input
              id="calc-fecha-notificacion"
              type="date"
              className="input"
              value={fechaNotificacion}
              onChange={(e) => setFechaNotificacion(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label htmlFor="calc-dias-termino">Días de Término Legal</label>
            <input
              id="calc-dias-termino"
              type="number"
              min={1}
              max={180}
              className="input"
              value={diasTermino}
              onChange={(e) => {
                setDiasTermino(Math.max(1, Number(e.target.value) || 1));
                setSelectedPreset('custom');
              }}
            />
          </div>

          <div className="field-group">
            <label htmlFor="calc-regimen">¿Cuándo Surte Efectos?</label>
            <select
              id="calc-regimen"
              className="select"
              value={regimenSurtimiento}
              onChange={(e) => {
                setRegimenSurtimiento(e.target.value as SurtimientoRegime);
                setSelectedPreset('custom');
              }}
            >
              <option value="dia_siguiente">
                Día hábil siguiente (Regla general Amparo / CNPCF / Mercantil)
              </option>
              <option value="mismo_dia">
                Mismo día hábil (Electrónica PJF / Autoridades / Laboral LFT)
              </option>
            </select>
          </div>

          <div className="field-group">
            <label htmlFor="calc-tipo-dias">Naturaleza del Plazo</label>
            <select
              id="calc-tipo-dias"
              className="select"
              value={tipoDias}
              onChange={(e) => {
                setTipoDias(e.target.value as DeadlineDayType);
                setSelectedPreset('custom');
              }}
            >
              <option value="habiles_judiciales">
                Días hábiles judiciales (excluye inhábiles PJF)
              </option>
              <option value="naturales">Días naturales corridos</option>
            </select>
          </div>
        </div>

        <div className="calc-result-panel" aria-live="polite">
          <div className="fatal-deadline-banner">
            <div>
              <small>Vencimiento Fatal del Término (23:59 hrs)</small>
              <strong>{formatHumanDateMX(result.fechaVencimientoFatal)}</strong>
            </div>
            <span className="badge badge-bronze">
              <Scale size={13} />
              {result.diasTermino}{' '}
              {result.tipoDias === 'habiles_judiciales' ? 'días hábiles' : 'días naturales'}
            </span>
          </div>

          <div className="timeline-steps">
            <div className="timeline-step">
              <span>1. Notificación</span>
              <strong>{formatHumanDateMX(result.fechaNotificacion)}</strong>
            </div>
            <div className="timeline-step">
              <span>2. Surte efectos</span>
              <strong>{formatHumanDateMX(result.fechaSurteEfectos)}</strong>
            </div>
            <div className="timeline-step">
              <span>3. Día 1 del cómputo</span>
              <strong>{formatHumanDateMX(result.fechaInicioComputo)}</strong>
            </div>
          </div>

          <div style={{ fontSize: '0.81rem', color: 'var(--ink-secondary)' }}>
            <strong>Fundamento aplicado:</strong> {result.fundamentoLegal}
          </div>

          {result.diasInhabilesExcluidos.length > 0 && (
            <div
              style={{
                fontSize: '0.78rem',
                background: 'var(--bg-sheet)',
                border: '1px solid var(--line-subtle)',
                borderRadius: 'var(--radius-sm)',
                padding: '0.7rem 0.85rem',
                maxHeight: '115px',
                overflowY: 'auto',
              }}
            >
              <strong style={{ display: 'block', marginBottom: '0.3rem' }}>
                <CalendarClock
                  size={13}
                  style={{ verticalAlign: 'text-bottom', marginRight: 4 }}
                />
                {result.diasInhabilesExcluidos.length} días inhábiles descontados del cómputo:
              </strong>
              <ul style={{ margin: 0, paddingLeft: '1.1rem', color: 'var(--ink-muted)' }}>
                {result.diasInhabilesExcluidos.slice(0, 8).map((d) => (
                  <li key={d.fecha}>
                    <span className="mono">{d.fecha}</span> — {d.motivo}
                  </li>
                ))}
                {result.diasInhabilesExcluidos.length > 8 && (
                  <li>
                    + {result.diasInhabilesExcluidos.length - 8} sábados/domingos adicionales
                    excluidos.
                  </li>
                )}
              </ul>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', paddingTop: '0.2rem' }}>
            <button
              id="btn-calc-share-whatsapp"
              type="button"
              className="btn btn-whatsapp"
              onClick={handleWhatsAppShare}
            >
              <Share2 size={15} />
              Compartir por WhatsApp
            </button>

            <button
              id="btn-calc-copy"
              type="button"
              className="btn btn-secondary"
              onClick={handleCopy}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? 'Cédula copiada' : 'Copiar cómputo'}
            </button>

            {onConvertDeadlineToTask && (
              <button
                id="btn-calc-to-task"
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  onConvertDeadlineToTask({
                    titulo: `Vencimiento fatal: ${materiaLabel}`,
                    fechaLimite: result.fechaVencimientoFatal,
                  })
                }
              >
                <FilePlus2 size={15} />
                Agendar en Expediente
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

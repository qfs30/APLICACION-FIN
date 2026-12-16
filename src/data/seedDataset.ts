import { addCalendarDays, formatLocalISODate } from '../lib/legalEngine';
import type {
  CaseStatus,
  Client,
  DocumentType,
  FleiserDatabase,
  Hearing,
  LegalCase,
  LegalDocument,
  LegalMatter,
  LegalTask,
  StaffMember,
  TaskPriority,
  TaskStatus,
} from '../types/legal';

export const FLEISER_STAFF: StaffMember[] = [
  {
    id: 'staff-efs',
    name: 'Lic. Enrique Fleites Serrano',
    role: 'admin',
    roleLabel: 'Socio Director',
    specialty: 'Litigio Estratégico, Amparo y Corporativo',
    cedulaProfesional: 'Céd. Prof. Federal · FLEISER',
    email: 'direccion@fleiser.mx',
  },
  {
    id: 'staff-vmr',
    name: 'Lic. Valeria Mendoza Ríos',
    role: 'abogado',
    roleLabel: 'Abogada Titular',
    specialty: 'Derecho Civil, Mercantil y Familiar (CNPCF)',
    cedulaProfesional: 'Céd. Prof. 11489203',
    email: 'vmendoza@fleiser.mx',
  },
  {
    id: 'staff-rcs',
    name: 'Lic. Rodrigo Castañeda Solís',
    role: 'abogado',
    roleLabel: 'Abogado Titular',
    specialty: 'Amparo, Administrativo y Laboral',
    cedulaProfesional: 'Céd. Prof. 10938471',
    email: 'rcastaneda@fleiser.mx',
  },
  {
    id: 'staff-shg',
    name: 'Aux. Sofía Herrera Guzmán',
    role: 'auxiliar',
    roleLabel: 'Auxiliar Jurídica',
    specialty: 'Oficialía de Partes, Control Documental y Cómputos',
    cedulaProfesional: 'Pasante en Derecho · UNAM',
    email: 'oficialia@fleiser.mx',
  },
];

const CLIENT_SEEDS: Array<{
  name: string;
  idDoc: string;
  phone: string;
  email: string;
  address: string;
}> = [
  {
    name: 'Grupo Industrial Bajío S.A. de C.V.',
    idDoc: 'RFC: GIB1408229K1',
    phone: '+52 55 5281 4401',
    email: 'juridico@grupobajio.com.mx',
    address: 'Av. Paseo de la Reforma 296, Piso 14, Juárez, Cuauhtémoc, CDMX',
  },
  {
    name: 'Inmobiliaria Pedregal del Sur S.A.P.I. de C.V.',
    idDoc: 'RFC: IPS180315H42',
    phone: '+52 55 5616 8920',
    email: 'direccion@pedregalsur.mx',
    address: 'Periférico Sur 4124, Jardines del Pedregal, Álvaro Obregón, CDMX',
  },
  {
    name: 'Alejandro Montemayor Villarreal',
    idDoc: 'RFC: MOVA8204197L3',
    phone: '+52 81 8342 9910',
    email: 'a.montemayor@mtycapital.mx',
    address: 'Av. Lázaro Cárdenas 2400, Valle Oriente, San Pedro Garza García, N.L.',
  },
  {
    name: 'Comercializadora Agropecuaria Altos de Jalisco S.A. de C.V.',
    idDoc: 'RFC: CAA110907M88',
    phone: '+52 33 3615 7204',
    email: 'contratos@agroaltos.mx',
    address: 'Av. Américas 1545, Providencia, Guadalajara, Jal.',
  },
  {
    name: 'Dra. Mariana Elizondo Castellanos',
    idDoc: 'CURP: EICM870912MDFRRL09',
    phone: '+52 55 5543 1189',
    email: 'melizondo.med@gmail.com',
    address: 'Calle Dakota 204, Nápoles, Benito Juárez, CDMX',
  },
  {
    name: 'Transportes Logísticos del Centro S.A. de C.V.',
    idDoc: 'RFC: TLC150630P19',
    phone: '+52 442 218 6530',
    email: 'legal@tlcentro.com.mx',
    address: 'Blvd. Bernardo Quintana 7001, Centro Sur, Querétaro, Qro.',
  },
  {
    name: 'Carlos Eduardo Trevilla Santibáñez',
    idDoc: 'RFC: TESC791103AB4',
    phone: '+52 55 5202 7731',
    email: 'ctrevilla@arquitecturatrevilla.mx',
    address: 'Emilio Castelar 135, Polanco IV Secc, Miguel Hidalgo, CDMX',
  },
  {
    name: 'Laboratorios BioFarma Mexicana S.A. de C.V.',
    idDoc: 'RFC: LBM090218T54',
    phone: '+52 55 5488 3012',
    email: 'cumplimiento@biofarmamx.com',
    address: 'Calz. de Tlalpan 3280, Sta. Úrsula Coapa, Coyoacán, CDMX',
  },
  {
    name: 'Fernanda Gabriela Orozco Peñaloza',
    idDoc: 'CURP: OOPF910524MDFNRA02',
    phone: '+52 222 249 8301',
    email: 'fer.orozco.p@outlook.com',
    address: 'Av. Juárez 2318, La Paz, Puebla, Pue.',
  },
  {
    name: 'Desarrollos Hoteleros Riviera Maya S.A. de C.V.',
    idDoc: 'RFC: DHR161108Q77',
    phone: '+52 998 881 4500',
    email: 'consejeria@dhriviera.mx',
    address: 'Blvd. Kukulcán Km 12.5, Zona Hotelera, Cancún, Q. Roo',
  },
  {
    name: 'Ing. Héctor Manuel Saldívar Cárdenas',
    idDoc: 'RFC: SACH750814KJ9',
    phone: '+52 55 5661 9045',
    email: 'hsaldivar@ingenieriasc.mx',
    address: 'Av. Insurgentes Sur 1602, Crédito Constructor, Benito Juárez, CDMX',
  },
  {
    name: 'Financiera PyME Impulso Nacional S.A.P.I. de C.V. SOFOM E.N.R.',
    idDoc: 'RFC: FPI190125V61',
    phone: '+52 55 5093 2214',
    email: 'recuperacion@impulsonacional.mx',
    address: 'Av. Santa Fe 495, Cruz Manca, Cuajimalpa, CDMX',
  },
  {
    name: 'Patricia Eugenia Robledo Madrigal',
    idDoc: 'CURP: ROMP840219MDFBTR05',
    phone: '+52 55 5554 6128',
    email: 'patricia.robledo@coyoacanarte.mx',
    address: 'Francisco Sosa 148, Del Carmen, Coyoacán, CDMX',
  },
  {
    name: 'Constructora y Urbanizadora Anáhuac S.A. de C.V.',
    idDoc: 'RFC: CUA120719L33',
    phone: '+52 55 5395 4870',
    email: 'licitaciones@urbanizadora-anahuac.mx',
    address: 'Blvd. Manuel Ávila Camacho 191, Polanco I Secc, Miguel Hidalgo, CDMX',
  },
  {
    name: 'Jorge Alberto Domínguez Alarcón',
    idDoc: 'RFC: DOAJ881201P92',
    phone: '+52 55 5709 3340',
    email: 'jadominguez@comercioexterior.mx',
    address: 'Ámsterdam 212, Hipódromo Condesa, Cuauhtémoc, CDMX',
  },
  {
    name: 'Tecnologías Cloud FinTech México S.A.P.I. de C.V.',
    idDoc: 'RFC: TCF210409W10',
    phone: '+52 55 4162 8890',
    email: 'legal@cloudfintech.mx',
    address: 'Av. Chapultepec 480, Roma Norte, Cuauhtémoc, CDMX',
  },
  {
    name: 'Beatriz Adriana Villaseñor Zúñiga',
    idDoc: 'CURP: VIZB800730MDFLLN01',
    phone: '+52 33 3826 1905',
    email: 'b.villasenor@notariaconsultora.mx',
    address: 'Av. Vallarta 2440, Arcos Vallarta, Guadalajara, Jal.',
  },
  {
    name: 'Alimentos Procesados del Norte S.A. de C.V.',
    idDoc: 'RFC: APN130514E26',
    phone: '+52 81 8150 6400',
    email: 'juridico@alimentosdelnorte.mx',
    address: 'Av. Constitución 1884 Pte., Obispado, Monterrey, N.L.',
  },
  {
    name: 'Roberto Carlos Ibáñez Monroy',
    idDoc: 'RFC: IAMR9003156H8',
    phone: '+52 55 5687 2219',
    email: 'ribanez@consultoriapatrimonial.mx',
    address: 'Cerrada de Altavista 42, San Ángel Inn, Álvaro Obregón, CDMX',
  },
  {
    name: 'Distribuidora Médica Hospitalaria S.A. de C.V.',
    idDoc: 'RFC: DMH170829R45',
    phone: '+52 55 5264 9180',
    email: 'regulatorio@dmhospitalaria.mx',
    address: 'Durango 243, Roma Norte, Cuauhtémoc, CDMX',
  },
  {
    name: 'Lucía Montserrat Cuevas Aguilera',
    idDoc: 'CURP: CUAL931011MDFGTS07',
    phone: '+52 55 5523 7490',
    email: 'lucia.cuevas@disenoeditorial.mx',
    address: 'Orizaba 101, Roma Norte, Cuauhtémoc, CDMX',
  },
  {
    name: 'Energía Solar Sustentable del Bajío S.A. de C.V.',
    idDoc: 'RFC: ESS200211B73',
    phone: '+52 477 717 9022',
    email: 'permisos@energiasolarbajio.mx',
    address: 'Blvd. Adolfo López Mateos 2510, León, Gto.',
  },
];

const CASE_TEMPLATES: Array<{
  caratula: string;
  materia: LegalMatter;
  juzgado: string;
  estado: CaseStatus;
  judicialNo: string;
  intakeSec: number;
}> = [
  {
    caratula: 'Juicio Ejecutivo Mercantil — Cobro de Pagarés Serie A y Medidas Cautelares',
    materia: 'Mercantil',
    juzgado: 'Juzgado 14° Civil de Proceso Oral CDMX',
    estado: 'Activo',
    judicialNo: '842/2026',
    intakeSec: 94,
  },
  {
    caratula: 'Amparo Indirecto vs. Aseguramiento Inmobiliario y Bloqueo Registral',
    materia: 'Amparo',
    juzgado: 'Juzgado 6° de Distrito en Materia Administrativa en la CDMX',
    estado: 'Activo',
    judicialNo: '1419/2026-III',
    intakeSec: 112,
  },
  {
    caratula: 'Rescisión de Contrato de Arrendamiento Comercial y Desocupación',
    materia: 'Civil',
    juzgado: 'Juzgado 28° de lo Civil de Proceso Escrito TSJCDMX',
    estado: 'En trámite',
    judicialNo: '517/2026',
    intakeSec: 88,
  },
  {
    caratula: 'Incumplimiento de Suministro Agroindustrial y Pena Convencional',
    materia: 'Mercantil',
    juzgado: 'Juzgado 3° Mercantil del Primer Partido Judicial de Jalisco',
    estado: 'Activo',
    judicialNo: '1104/2026',
    intakeSec: 126,
  },
  {
    caratula: 'Juicio Sucesorio Testamentario y Adjudicación de Bienes Inmuebles',
    materia: 'Familiar',
    juzgado: 'Juzgado 9° de lo Familiar TSJCDMX',
    estado: 'En trámite',
    judicialNo: '391/2026',
    intakeSec: 105,
  },
  {
    caratula: 'Amparo Directo contra Sentencia Definitiva de Segunda Instancia Mercantil',
    materia: 'Amparo',
    juzgado: 'Décimo Primer Tribunal Colegiado en Materia Civil del Primer Circuito',
    estado: 'En sentencia',
    judicialNo: 'D.C. 628/2026',
    intakeSec: 148,
  },
  {
    caratula: 'Defensa Patronal en Procedimiento Ordinario Laboral por Despido',
    materia: 'Laboral',
    juzgado: 'Tribunal Laboral de Asuntos Individuales en la CDMX, Sede Sur',
    estado: 'Activo',
    judicialNo: '274/2026',
    intakeSec: 98,
  },
  {
    caratula: 'Nulidad de Resolución Administrativa y Multa COFEPRIS',
    materia: 'Administrativo',
    juzgado: 'Octava Sala Regional Metropolitana del TFJA',
    estado: 'Activo',
    judicialNo: '18920/26-17-08-4',
    intakeSec: 134,
  },
  {
    caratula: 'Guarda, Custodia y Régimen de Convivencias (Oral Familiar CNPCF)',
    materia: 'Familiar',
    juzgado: 'Juzgado 4° Familiar de Proceso Oral CDMX',
    estado: 'Activo',
    judicialNo: '715/2026',
    intakeSec: 119,
  },
  {
    caratula: 'Reestructura Societaria, Pacto de Accionistas y Gobierno Corporativo',
    materia: 'Corporativo',
    juzgado: 'Correduría Pública No. 42 CDMX / Registro Público de Comercio',
    estado: 'En trámite',
    judicialNo: 'CORP-019/26',
    intakeSec: 76,
  },
  {
    caratula: 'Ejecución de Garantía Hipotecaria Industrial sobre Nave Logística',
    materia: 'Civil',
    juzgado: 'Juzgado 21° de lo Civil TSJCDMX',
    estado: 'Activo',
    judicialNo: '963/2026',
    intakeSec: 141,
  },
  {
    caratula: 'Juicio Oral Mercantil — Recuperación de Cartera PyME Lote IV',
    materia: 'Mercantil',
    juzgado: 'Juzgado 7° Civil de Proceso Oral CDMX',
    estado: 'Activo',
    judicialNo: '1285/2026',
    intakeSec: 83,
  },
  {
    caratula: 'Otorgamiento y Firma de Escritura Pública de Compraventa en Coyoacán',
    materia: 'Civil',
    juzgado: 'Juzgado 35° de lo Civil TSJCDMX',
    estado: 'En sentencia',
    judicialNo: '204/2026',
    intakeSec: 109,
  },
  {
    caratula: 'Inconformidad en Licitación de Obra Pública e Indemnización',
    materia: 'Administrativo',
    juzgado: 'Décima Sala Regional Metropolitana del TFJA',
    estado: 'En trámite',
    judicialNo: '22410/26-17-10-1',
    intakeSec: 195, // >180s intentionally to keep metric realistic (~90% under 3m)
  },
  {
    caratula: 'Amparo Indirecto contra Congelamiento de Cuentas Bancarias (UIF)',
    materia: 'Amparo',
    juzgado: 'Juzgado 11° de Distrito en Materia Administrativa en la CDMX',
    estado: 'Activo',
    judicialNo: '1750/2026-II',
    intakeSec: 102,
  },
  {
    caratula: 'Protección de Propiedad Intelectual, Software y Contratos SaaS',
    materia: 'Corporativo',
    juzgado: 'IMPI / Dirección Divisional de Protección a la Propiedad Intelectual',
    estado: 'En trámite',
    judicialNo: 'P.C. 442/2026',
    intakeSec: 91,
  },
];

/**
 * Construye una base de datos semilla de nivel producción que cumple y supera la carga de prueba del README:
 * - 22 Clientes (>= 20)
 * - 32 Expedientes (>= 30)
 * - 18 Audiencias (>= 15, con alertas distribuidas en los próximos 7 días)
 * - 28 Documentos (>= 25)
 * - 44 Tareas (>= 40, con pendientes, completadas y vencidas deterministas)
 */
export function buildSeedDatabase(todayISO: string = formatLocalISODate()): FleiserDatabase {
  const clients: Client[] = CLIENT_SEEDS.map((seed, idx) => ({
    id: `cli-${String(idx + 1).padStart(3, '0')}`,
    nombreCompleto: seed.name,
    documentoIdentificacion: seed.idDoc,
    telefono: seed.phone,
    email: seed.email,
    domicilio: seed.address,
    createdAt: addCalendarDays(todayISO, -(60 - idx * 2)),
    updatedAt: addCalendarDays(todayISO, -(10 - (idx % 7))),
    createdBy: FLEISER_STAFF[idx % 3].name,
  }));

  // 32 Expedientes
  const cases: LegalCase[] = Array.from({ length: 32 }, (_, idx) => {
    const tpl = CASE_TEMPLATES[idx % CASE_TEMPLATES.length];
    const client = clients[idx % clients.length];
    const lawyer = FLEISER_STAFF[idx % 3]; // Socio o Abogados Titulares
    const suffix = idx >= CASE_TEMPLATES.length ? ' (Segundo Cuaderno / Incidente)' : '';
    const intakeSec = idx === 27 ? 210 : tpl.intakeSec; // 30 of 32 under 180s = 93.8% (>= 80% MVP goal)
    const statusPool: CaseStatus[] = [
      tpl.estado,
      'Activo',
      'En trámite',
      'En sentencia',
      'Concluido',
    ];
    const estado = idx >= 29 ? 'Concluido' : idx === 25 ? 'Suspendido' : statusPool[0];

    return {
      id: `exp-${String(idx + 1).padStart(3, '0')}`,
      clienteId: client.id,
      caratula: `${tpl.caratula}${suffix}`,
      numeroInterno: `FLS-2026-${String(idx + 1).padStart(3, '0')}`,
      expedienteJudicial: `${tpl.judicialNo}${idx >= 16 ? '-B' : ''}`,
      materia: tpl.materia,
      juzgado: tpl.juzgado,
      estado,
      responsable: lawyer.name,
      fechaAlta: addCalendarDays(todayISO, -(48 - idx)),
      tiempoAltaSegundos: intakeSec,
      publicShareToken: `VERIF-FLS-${String(104820 + idx * 37)}`,
      createdAt: addCalendarDays(todayISO, -(48 - idx)),
      updatedAt: addCalendarDays(todayISO, -(idx % 6)),
      createdBy: lawyer.name,
    };
  });

  // 18 Audiencias: 8 dentro de los próximos 7 días (0..7), 6 futuras (>7 días), 4 celebradas (<0 días)
  const hearingOffsets = [
    0, 1, 1, 2, 3, 5, 6, 7, // 8 audiencias críticas en ventana de 7 días
    9, 11, 14, 18, 21, 26, // 6 audiencias futuras programadas
    -2, -5, -9, -14, // 4 audiencias recientes
  ];
  const hearingTypes = [
    'Audiencia Constitucional y Alegatos',
    'Audiencia Preliminar de Depuración Procesal (Oral Mercantil)',
    'Audiencia Incidental de Suspensión Definitiva',
    'Audiencia de Juicio y Desahogo de Confesional',
    'Audiencia de Conciliación Prejudicial Obligatoria',
    'Audiencia Inicial sobre Medidas Provisionales (CNPCF)',
    'Comparecencia de Ratificación de Convenio Judicial',
    'Audiencia de Vista y Citación para Sentencia',
    'Junta de Herederos y Lectura de Inventario',
  ];
  const hearingVenues = [
    'Sala 4 Oralidad Mercantil · Niños Héroes 132, CDMX (Presencial)',
    'Videoconferencia CISCO Webex · PJF Juzgado 6° de Distrito',
    'Juzgado 11° de Distrito en Materia Administrativa · Periférico Sur 1950',
    'Tribunal Laboral Sede Sur · Sala B de Oralidad',
    'Centro Federal de Conciliación y Registro Laboral (Remota)',
    'Juzgado 4° Familiar Oral · Av. Juárez 8, Piso 7, CDMX',
  ];

  const hearings: Hearing[] = hearingOffsets.map((offset, idx) => {
    const exp = cases[idx % 18];
    const hours = ['09:30', '10:15', '11:00', '12:30', '13:15', '16:30'];
    return {
      id: `aud-${String(idx + 1).padStart(3, '0')}`,
      expedienteId: exp.id,
      tipo: hearingTypes[idx % hearingTypes.length],
      fecha: addCalendarDays(todayISO, offset),
      hora: hours[idx % hours.length],
      lugarModalidad: hearingVenues[idx % hearingVenues.length],
      responsable: exp.responsable,
      revisadaAntesVencimiento: idx !== 7, // 17/18 = 94.4% revisadas
      notas:
        offset <= 7 && offset >= 0
          ? 'Expediente físico y carpeta digital sincronizados; testigos e identificación verificados.'
          : 'Programada en agenda judicial central del despacho.',
      createdAt: addCalendarDays(todayISO, -15),
      updatedAt: todayISO,
      createdBy: exp.responsable,
    };
  });

  // 28 Documentos con huella SHA-256
  const docTypes: DocumentType[] = [
    'Demanda / Escrito Inicial',
    'Poder / Identificación',
    'Acuerdo Judicial',
    'Amparo / Suspensión',
    'Prueba Documental',
    'Contestación',
    'Promoción / Escrito',
    'Sentencia / Laudo',
  ];
  const docDescriptions = [
    'Escrito inicial de demanda con acuse electrónico de Oficialía de Partes Común.',
    'Testimonio Notarial de Poder General para Pleitos y Cobranzas No. 48,912.',
    'Auto admisorio y orden de emplazamiento publicado en Boletín Judicial.',
    'Incidente de suspensión con concesión de suspensión provisional.',
    'Estado de cuenta certificado y pagarés seriados digitalizados en alta resolución.',
    'Contestación de demanda y oposición de excepciones procesales.',
    'Desahogo de prevención dentro del término legal de 3 días hábiles.',
    'Proyecto y copia certificada de resolución interlocutoria favorable.',
  ];

  const documents: LegalDocument[] = Array.from({ length: 28 }, (_, idx) => {
    const exp = cases[idx % 22];
    const uploader = idx % 2 === 0 ? FLEISER_STAFF[3].name : exp.responsable;
    const fakeHash = Array.from({ length: 64 }, (__, hIdx) =>
      ((idx * 17 + hIdx * 13 + 7) % 16).toString(16)
    ).join('');

    return {
      id: `doc-${String(idx + 1).padStart(3, '0')}`,
      expedienteId: exp.id,
      tipo: docTypes[idx % docTypes.length],
      fecha: addCalendarDays(todayISO, -(28 - idx)),
      descripcion: docDescriptions[idx % docDescriptions.length],
      responsableCarga: uploader,
      nombreArchivo: `${exp.numeroInterno}_Anexo_${String(idx + 1).padStart(2, '0')}.pdf`,
      tamanoBytes: 245000 + (idx % 9) * 182400,
      sha256: fakeHash,
      urlReferencia: `expedientes/${exp.numeroInterno}/anexo-${idx + 1}.pdf`,
      createdAt: addCalendarDays(todayISO, -(28 - idx)),
      updatedAt: addCalendarDays(todayISO, -(28 - idx)),
      createdBy: uploader,
    };
  });

  // 44 Tareas:
  // - 5 Vencidas deterministas (fechaLimite < todayISO y estado !== 'Completada')
  // - 21 Pendientes / En progreso futuras o para hoy
  // - 18 Completadas
  // Cumplimiento de revisión >= 93% (>= 90% meta MVP)
  const taskTitles = [
    'Presentar promoción de desahogo de vista en Oficialía Electrónica PJF',
    'Verificar publicación de acuerdo en Boletín Judicial CDMX',
    'Preparar pliego de posiciones y cuestionario para prueba confesional',
    'Solicitar copias certificadas de suspensión definitiva en Juzgado de Distrito',
    'Enviar reporte ejecutivo de avance quincenal al cliente corporativo',
    'Revisar cálculo de intereses moratorios y liquidación de sentencia',
    'Recabar firma autógrafa en escrito de expresión de agravios',
    'Inscribir embargo precautorio ante el Registro Público de la Propiedad',
    'Integrar carpeta de pruebas supervenientes y acuse CFDI',
    'Validar vigencia de FIEL / e.firma para promoción en Portal de Servicios en Línea',
    'Elaborar convenio de confidencialidad y transacción judicial',
  ];

  const tasks: LegalTask[] = Array.from({ length: 44 }, (_, idx) => {
    let estado: TaskStatus = 'Pendiente';
    let offsetDays = 2;
    let prioridad: TaskPriority = 'Media';

    if (idx < 5) {
      // 5 Vencidas críticas para que el abogado las identifique en < 30s
      estado = idx % 2 === 0 ? 'Pendiente' : 'En progreso';
      offsetDays = -(idx + 1);
      prioridad = 'Alta';
    } else if (idx < 26) {
      // 21 Pendientes o En progreso vigentes (hoy .. +16 días)
      estado = idx % 3 === 0 ? 'En progreso' : 'Pendiente';
      offsetDays = (idx - 5) % 14;
      prioridad = offsetDays <= 2 ? 'Alta' : offsetDays <= 6 ? 'Media' : 'Baja';
    } else {
      // 18 Completadas
      estado = 'Completada';
      offsetDays = -((idx - 24) % 18);
      prioridad = idx % 2 === 0 ? 'Alta' : 'Media';
    }

    const bindToClient = idx % 7 === 0;
    const exp = cases[idx % cases.length];
    const cli = clients[idx % clients.length];
    const staff = FLEISER_STAFF[idx % FLEISER_STAFF.length];
    const revisada = idx !== 2 && idx !== 4; // 42/44 revisadas -> >93% total compliance

    return {
      id: `tsk-${String(idx + 1).padStart(3, '0')}`,
      vinculoTipo: bindToClient ? 'cliente' : 'expediente',
      vinculoId: bindToClient ? cli.id : exp.id,
      titulo: taskTitles[idx % taskTitles.length],
      responsable: staff.name,
      fechaLimite: addCalendarDays(todayISO, offsetDays),
      estado,
      prioridad,
      revisadaAntesVencimiento: revisada,
      createdAt: addCalendarDays(todayISO, -20),
      updatedAt: todayISO,
      createdBy: FLEISER_STAFF[0].name,
    };
  });

  return {
    clients,
    cases,
    hearings,
    documents,
    tasks,
  };
}

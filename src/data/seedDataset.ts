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
    roleLabel: 'Titular · Servicios Legales Fleites Serrano (E²FS)',
    specialty:
      'Asesoría Preventiva, Contratos, Gestión Notarial y Regularización Inmobiliaria en Yucatán',
    cedulaProfesional: 'Servicios Legales Fleites Serrano · E²FS',
    email: 'contacto@fleitesserrano.mx',
  },
  {
    id: 'staff-vmr',
    name: 'Mtra. Valeria Mendoza Ríos',
    role: 'abogado',
    roleLabel: 'Colaboradora Jurídica Extrajudicial',
    specialty: 'Contratos Civiles, Convenios Familiares y Permisos de Viaje para Menores',
    cedulaProfesional: 'Área Civil y Familiar Preventiva',
    email: 'contratos@fleitesserrano.mx',
  },
  {
    id: 'staff-rcs',
    name: 'Lic. Rodrigo Castañeda Solís',
    role: 'abogado',
    roleLabel: 'Colaborador Jurídico Corporativo',
    specialty: 'Trámites Administrativos, Compliance Laboral Empresarial y Gestión ZOFEMAT',
    cedulaProfesional: 'Área Corporativa y Administrativa',
    email: 'corporativo@fleitesserrano.mx',
  },
  {
    id: 'staff-shg',
    name: 'Aux. Sofía Herrera Guzmán',
    role: 'auxiliar',
    roleLabel: 'Auxiliar Documental y Catastral',
    specialty: 'Integración Documental, INSEJUPY, Apostilla y Copias Certificadas',
    cedulaProfesional: 'Gestión Documental y Oficialía Administrativa',
    email: 'documental@fleitesserrano.mx',
  },
];

// Datos ficticios de prueba ambientados en Progreso, Mérida, costa yucateca y Cancún
// (Cero información real de clientes o proyectos privados del usuario)
const CLIENT_SEEDS: Array<{
  name: string;
  idDoc: string;
  phone: string;
  email: string;
  address: string;
}> = [
  {
    name: 'Desarrolladora Costera Montejo S.A. de C.V.',
    idDoc: 'RFC: DCM1904128A1',
    phone: '+52 999 944 1201',
    email: 'direccion@costeramontejo.example',
    address: 'Prolongación Paseo de Montejo 412, Gonzalo Guerrero, Mérida, Yucatán',
  },
  {
    name: 'Operadora Marítima de Yucalpetén S.A. de C.V.',
    idDoc: 'RFC: OMY170823K42',
    phone: '+52 969 935 4480',
    email: 'administracion@maritimayucalpeten.example',
    address: 'Puerto de Abrigo de Yucalpetén Lote 14, Progreso, Yucatán',
  },
  {
    name: 'Inmobiliaria Brisas de Chelem S.A.P.I. de C.V.',
    idDoc: 'RFC: IBC210115M73',
    phone: '+52 999 928 7310',
    email: 'contratos@brisaschelem.example',
    address: 'Calle 17 por 88, Comisaría de Chelem, Progreso, Yucatán',
  },
  {
    name: 'Andrés Felipe Pech Escalante',
    idDoc: 'RFC: PEEA8407197H2',
    phone: '+52 969 102 3319',
    email: 'apechescalante@correo.example',
    address: 'Calle 80 No. 142, Centro, Progreso, Yucatán',
  },
  {
    name: 'Hotel Boutique Arrecife Chicxulub S. de R.L.',
    idDoc: 'RFC: HBA200309T91',
    phone: '+52 999 941 6605',
    email: 'gerencia@arrecifechicxulub.example',
    address: 'Calle 19 No. 210, Chicxulub Puerto, Progreso, Yucatán',
  },
  {
    name: 'Servicios Logísticos del Mayab S.A. de C.V.',
    idDoc: 'RFC: SLM160930P14',
    phone: '+52 999 981 2450',
    email: 'compliance@logisticamayab.example',
    address: 'Anillo Periférico Poniente Km 38, Mérida, Yucatán',
  },
  {
    name: 'Dra. Carolina Beatriz Canto Soberanis',
    idDoc: 'CURP: CASC880514MYNRL04',
    phone: '+52 999 920 8841',
    email: 'carolina.canto@correo.example',
    address: 'Calle 60 Norte No. 318, Alcalá Martín, Mérida, Yucatán',
  },
  {
    name: 'Constructora Residencial Conkal S.A. de C.V.',
    idDoc: 'RFC: CRC181120E55',
    phone: '+52 999 948 3102',
    email: 'escrituras@residencialconkal.example',
    address: 'Carretera Mérida–Motul Km 7.5, Conkal, Yucatán',
  },
  {
    name: 'María Guadalupe Dzib Cetina',
    idDoc: 'CURP: DICM910218MYCTN07',
    phone: '+52 998 884 1920',
    email: 'mg.dzib@correo.example',
    address: 'Av. Bonampak SM 6, Cancún, Quintana Roo',
  },
  {
    name: 'Comercializadora Portuaria Peninsular S.A. de C.V.',
    idDoc: 'RFC: CPP150618Q32',
    phone: '+52 969 934 7120',
    email: 'operaciones@portuariapeninsular.example',
    address: 'Calle 31 No. 184, Colonia Ismael García, Progreso, Yucatán',
  },
  {
    name: 'Arq. Fernando José Evia Cámara',
    idDoc: 'RFC: EICF790922L18',
    phone: '+52 999 926 5514',
    email: 'fevia@estudioarquitectura.example',
    address: 'Av. García Lavín 280, San Ramón Norte, Mérida, Yucatán',
  },
  {
    name: 'Grupo Gastronómico Paseo del Mar S.A. de C.V.',
    idDoc: 'RFC: GGP210704V88',
    phone: '+52 969 935 9012',
    email: 'rh@paseodelmar.example',
    address: 'Malecón Tradicional Calle 19 No. 98, Progreso, Yucatán',
  },
  {
    name: 'Claudia Patricia Novelo Gamboa',
    idDoc: 'CURP: NOGC831204MYNMB02',
    phone: '+52 999 943 0917',
    email: 'claudia.novelo@correo.example',
    address: 'Calle 45 No. 402, Fracc. Las Américas, Mérida, Yucatán',
  },
  {
    name: 'Parque Industrial Umán Sur S.A.P.I. de C.V.',
    idDoc: 'RFC: PIU140227B64',
    phone: '+52 999 919 4200',
    email: 'legal@umansur.example',
    address: 'Carretera Mérida–Umán Km 14, Umán, Yucatán',
  },
  {
    name: 'Ricardo Antonio Solís Balam',
    idDoc: 'RFC: SOBR860111N45',
    phone: '+52 998 892 3140',
    email: 'ricardo.solis@correo.example',
    address: 'Av. Huayacán Km 4, Cancún, Quintana Roo',
  },
  {
    name: 'Plataforma Digital Kukulcán Tech S.A.P.I. de C.V.',
    idDoc: 'RFC: PDK220519W20',
    phone: '+52 999 412 8809',
    email: 'corporativo@kukulcantech.example',
    address: 'Torre Vía Montejo Piso 6, Mérida, Yucatán',
  },
  {
    name: 'Elena del Rosario Alcocer Pacheco',
    idDoc: 'CURP: AOPE800825MYNLC09',
    phone: '+52 969 935 1844',
    email: 'elena.alcocer@correo.example',
    address: 'Calle 27 No. 119, Nueva Yucalpetén, Progreso, Yucatán',
  },
  {
    name: 'Agroexportadora Cítricos del Sur S.A. de C.V.',
    idDoc: 'RFC: ACS130310E71',
    phone: '+52 999 951 6408',
    email: 'contratos@citricossur.example',
    address: 'Calle 21 No. 89, Colonia México, Mérida, Yucatán',
  },
  {
    name: 'Mauricio Javier Loria Castillo',
    idDoc: 'RFC: LOCM900607R12',
    phone: '+52 999 924 1190',
    email: 'mloria@patrimoniopeninsular.example',
    address: 'Calle 15 No. 214, Temozón Norte, Mérida, Yucatán',
  },
  {
    name: 'Clínica Integral Salud Peninsular S.C.',
    idDoc: 'RFC: CIS190814T33',
    phone: '+52 999 925 7710',
    email: 'direccion@saludpeninsular.example',
    address: 'Av. Colón 502, García Ginerés, Mérida, Yucatán',
  },
  {
    name: 'Sofía Alejandra Sabido Cruz',
    idDoc: 'CURP: SACS940412MYNBD05',
    phone: '+52 969 104 5220',
    email: 'sofia.sabido@correo.example',
    address: 'Calle 14 No. 76, Chuburná Puerto, Progreso, Yucatán',
  },
  {
    name: 'Energía Limpia del Golfo S.A. de C.V.',
    idDoc: 'RFC: ELG201003H66',
    phone: '+52 999 942 8130',
    email: 'tramites@energiadelgolfo.example',
    address: 'Paseo de Montejo 498, Centro, Mérida, Yucatán',
  },
];

// 100% Servicios Jurídicos Preventivos, Extrajudiciales, Notariales, Documentales y Catastrales (Cero Litigio)
const CASE_TEMPLATES: Array<{
  caratula: string;
  materia: LegalMatter;
  juzgado: string;
  estado: CaseStatus;
  judicialNo: string;
  intakeSec: number;
}> = [
  {
    caratula: 'Regularización Catastral, Cédula Vigente y Plano Topográfico INSEJUPY',
    materia: 'Inmobiliario',
    juzgado: 'INSEJUPY Yucatán / Dirección de Catastro Municipal de Progreso',
    estado: 'Activo',
    judicialNo: 'INSE-2026-842',
    intakeSec: 94,
  },
  {
    caratula: 'Gestión Notarial de Compraventa de Predio Urbano y Cancelación de Gravamen',
    materia: 'Notarial',
    juzgado: 'Notaría Pública en Mérida (Coordinación Extrajudicial y Certificados)',
    estado: 'Activo',
    judicialNo: 'NOT-2026-419',
    intakeSec: 112,
  },
  {
    caratula: 'Elaboración de Contrato de Arrendamiento Habitacional y Comercial Blindado',
    materia: 'Civil',
    juzgado: 'Asesoría Extrajudicial y Firma con Ratificación Preventiva E²FS',
    estado: 'En trámite',
    judicialNo: 'CONT-2026-517',
    intakeSec: 88,
  },
  {
    caratula: 'Auditoría Legal Preventiva y Paquete de Contratos Individuales de Trabajo (LFT)',
    materia: 'Laboral',
    juzgado: 'Cumplimiento Preventivo Interno / Reglamento Interior de Trabajo',
    estado: 'Activo',
    judicialNo: 'LAB-2026-104',
    intakeSec: 126,
  },
  {
    caratula: 'Gestión de Permiso de Viaje para Menor al Extranjero y Cotejo Documental',
    materia: 'Familiar',
    juzgado: 'Notaría Pública / Secretaría de Relaciones Exteriores (Trámite Consular)',
    estado: 'En trámite',
    judicialNo: 'FAM-2026-391',
    intakeSec: 105,
  },
  {
    caratula: 'Constitución Societaria, Pacto de Socios y Actas de Asamblea Ordinaria',
    materia: 'Corporativo',
    juzgado: 'Notaría Pública / Registro Público de Comercio de Yucatán',
    estado: 'Activo',
    judicialNo: 'CORP-2026-628',
    intakeSec: 148,
  },
  {
    caratula: 'Trámite de Concesión ZOFEMAT, Derechos Federales y Renovación de Zona Costera',
    materia: 'Administrativo',
    juzgado: 'SEMARNAT / Dirección de ZOFEMAT H. Ayuntamiento de Progreso',
    estado: 'Activo',
    judicialNo: 'ZOF-2026-274',
    intakeSec: 98,
  },
  {
    caratula: 'Apostilla Estatal de Actas del Registro Civil y Legalización Consular',
    materia: 'Administrativo',
    juzgado: 'Secretaría General de Gobierno del Estado de Yucatán / SRE',
    estado: 'Activo',
    judicialNo: 'APOS-2026-920',
    intakeSec: 134,
  },
  {
    caratula: 'Revisión de Promesa de Compraventa Inmobiliaria y Estudio de Libertad de Gravamen',
    materia: 'Inmobiliario',
    juzgado: 'INSEJUPY — Registro Público de la Propiedad de Yucatán',
    estado: 'Activo',
    judicialNo: 'INSE-2026-715',
    intakeSec: 119,
  },
  {
    caratula: 'Gobierno Corporativo, Poderes Generales y Registro de Marca ante el IMPI',
    materia: 'Corporativo',
    juzgado: 'Notaría Pública / Instituto Mexicano de la Propiedad Industrial',
    estado: 'En trámite',
    judicialNo: 'CORP-2026-019',
    intakeSec: 76,
  },
  {
    caratula: 'Convenio Extrajudicial de Terminación Laboral y Finiquito Ratificado',
    materia: 'Laboral',
    juzgado: 'Centro de Conciliación Laboral del Estado de Yucatán (Gestión Preventiva)',
    estado: 'Activo',
    judicialNo: 'CONC-2026-963',
    intakeSec: 141,
  },
  {
    caratula: 'Contrato Mercantil de Suministro, Confidencialidad (NDA) y Garantías',
    materia: 'Mercantil',
    juzgado: 'Asesoría Corporativa Extrajudicial E²FS · Mérida, Yucatán',
    estado: 'Activo',
    judicialNo: 'MERC-2026-285',
    intakeSec: 83,
  },
  {
    caratula: 'Obtención de Copias Certificadas, Rectificación Administrativa y Aviso Catastral',
    materia: 'Notarial',
    juzgado: 'Archivo Notarial del Estado de Yucatán / Catastro Mérida',
    estado: 'En trámite',
    judicialNo: 'ARCH-2026-204',
    intakeSec: 109,
  },
  {
    caratula: 'Licencia Municipal de Funcionamiento, Uso de Suelo y Protección Civil Comercial',
    materia: 'Administrativo',
    juzgado: 'Ventanilla Única Municipal de Mérida / Progreso',
    estado: 'En trámite',
    judicialNo: 'MUN-2026-410',
    intakeSec: 195, // >180s intencional para mantener métrica realista (~93.8% < 3m)
  },
  {
    caratula: 'Protocolo Patrimonial Familiar, Testamento y Donación en Gestión Notarial',
    materia: 'Familiar',
    juzgado: 'Notaría Pública de Yucatán (Coordinación Documental Previa)',
    estado: 'Activo',
    judicialNo: 'PAT-2026-750',
    intakeSec: 102,
  },
  {
    caratula: 'Revisión Preventiva de Contratos SaaS, Aviso de Privacidad (LFPDPPP) y Términos',
    materia: 'Corporativo',
    juzgado: 'Consultoría Digital y Compliance · Servicios Legales Fleites Serrano',
    estado: 'En trámite',
    judicialNo: 'DIG-2026-442',
    intakeSec: 91,
  },
];

/**
 * Base de datos semilla de nivel producción ambientada en Yucatán (100% preventiva/extrajudicial)
 * que cumple y supera la carga de prueba del README:
 * - 22 Clientes (>= 20)
 * - 32 Expedientes (>= 30)
 * - 18 Citas / Comparecencias (>= 15, con 8 en los próximos 7 días)
 * - 28 Documentos (>= 25)
 * - 44 Tareas (>= 40, con pendientes, completadas y 5 vencidas deterministas)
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

  // 32 Expedientes preventivos / extrajudiciales
  const cases: LegalCase[] = Array.from({ length: 32 }, (_, idx) => {
    const tpl = CASE_TEMPLATES[idx % CASE_TEMPLATES.length];
    const client = clients[idx % clients.length];
    const lawyer = FLEISER_STAFF[idx % 3];
    const suffix = idx >= CASE_TEMPLATES.length ? ' (Segunda Etapa / Seguimiento)' : '';
    const intakeSec = idx === 27 ? 210 : tpl.intakeSec; // 30/32 < 180s = 93.8% (>= 80% MVP goal)
    const estado: CaseStatus =
      idx >= 29 ? 'Concluido' : idx === 25 ? 'Suspendido' : tpl.estado;

    return {
      id: `exp-${String(idx + 1).padStart(3, '0')}`,
      clienteId: client.id,
      caratula: `${tpl.caratula}${suffix}`,
      numeroInterno: `E2FS-2026-${String(idx + 1).padStart(3, '0')}`,
      expedienteJudicial: `${tpl.judicialNo}${idx >= 16 ? '-B' : ''}`,
      materia: tpl.materia,
      juzgado: tpl.juzgado,
      estado,
      responsable: lawyer.name,
      fechaAlta: addCalendarDays(todayISO, -(48 - idx)),
      tiempoAltaSegundos: intakeSec,
      publicShareToken: `VERIF-E2FS-${String(104820 + idx * 37)}`,
      createdAt: addCalendarDays(todayISO, -(48 - idx)),
      updatedAt: addCalendarDays(todayISO, -(idx % 6)),
      createdBy: lawyer.name,
    };
  });

  // 18 Citas, Firmas Notariales y Comparecencias Administrativas: 8 dentro de los próximos 7 días (0..7)
  const hearingOffsets = [
    0, 1, 1, 2, 3, 5, 6, 7, // 8 citas críticas en ventana de 7 días
    9, 11, 14, 18, 21, 26, // 6 citas futuras
    -2, -5, -9, -14, // 4 citas concluidas recientes
  ];
  const hearingTypes = [
    'Cita de Firma de Escritura en Notaría (Coordinación Extrajudicial)',
    'Videollamada de Diagnóstico Jurídico Preventivo',
    'Comparecencia Administrativa ante Catastro Municipal de Progreso',
    'Revisión de Folio y Certificados en Ventanilla INSEJUPY Mérida',
    'Entrega de Documentación Apostillada y Copias Certificadas',
    'Mesa de Revisión Contractual y Firma de Convenio Bilateral',
    'Trámite de Ratificación de Convenio ante Centro de Conciliación',
    'Cotejo de Documentación para Permiso de Viaje de Menor',
    'Verificación de Expediente ZOFEMAT y Derechos Federales',
  ];
  const hearingVenues = [
    'Videollamada Ejecutiva Google Meet · Servicios Legales Fleites Serrano (E²FS)',
    'Notaría Pública · Zona Norte Mérida, Yucatán (Presencial)',
    'Ventanilla INSEJUPY · Calle 90 s/n, Bojórquez, Mérida, Yucatán',
    'Dirección de Catastro y ZOFEMAT · Palacio Municipal, Progreso, Yucatán',
    'Secretaría General de Gobierno de Yucatán · Dirección de Apostilla, Mérida',
    'Despacho E²FS · Atención Previa Cita, Progreso / Mérida, Yucatán',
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
          ? 'Identificaciones vigentes, recibos de derechos y carpeta documental verificados.'
          : 'Agendada en calendario operativo de Servicios Legales Fleites Serrano.',
      createdAt: addCalendarDays(todayISO, -15),
      updatedAt: todayISO,
      createdBy: exp.responsable,
    };
  });

  // 28 Documentos Preventivos / Extrajudiciales con huella SHA-256
  const docTypes: DocumentType[] = [
    'Contrato / Convenio',
    'Gestión Notarial / Escritura',
    'Cédula / Plano Catastral (INSEJUPY)',
    'Apostilla / Legalización',
    'Permiso de Viaje para Menores',
    'Compliance / Laboral Preventivo',
    'Acta / Documento Corporativo',
    'Dictamen Jurídico Preventivo',
  ];
  const docDescriptions = [
    'Proyecto final de contrato revisado con cláusulas de garantía y jurisdicción en Yucatán.',
    'Certificado de libertad de gravamen y antecedente registral verificado ante INSEJUPY.',
    'Cédula catastral actualizada y plano georreferenciado del Catastro Municipal de Progreso.',
    'Constancia de apostilla estatal y copias certificadas digitalizadas en alta resolución.',
    'Formato autorizado y anexos de identificación para permiso de viaje de menor.',
    'Paquete preventivo de contrato individual de trabajo, recibos y reglamento interno (LFT).',
    'Acta protocolizada y actualización de poderes corporativos para gestión bancaria.',
    'Dictamen jurídico preventivo sobre situación documental, riesgos y ruta de regularización.',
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
      nombreArchivo: `${exp.numeroInterno}_Doc_${String(idx + 1).padStart(2, '0')}.pdf`,
      tamanoBytes: 245000 + (idx % 9) * 182400,
      sha256: fakeHash,
      urlReferencia: `expedientes/${exp.numeroInterno}/documento-${idx + 1}.pdf`,
      createdAt: addCalendarDays(todayISO, -(28 - idx)),
      updatedAt: addCalendarDays(todayISO, -(28 - idx)),
      createdBy: uploader,
    };
  });

  // 44 Tareas Preventivas y Plazos Administrativos:
  // - 5 Vencidas deterministas (fechaLimite < todayISO y estado !== 'Completada')
  // - 21 Pendientes / En progreso
  // - 18 Completadas
  const taskTitles = [
    'Ingresar solicitud de actualización de cédula y plano catastral en Progreso',
    'Recoger certificado de libertad de gravamen vigente en INSEJUPY Mérida',
    'Enviar borrador final de contrato mercantil para visto bueno del cliente',
    'Validar comprobante de pago de derechos estatales y federales (ZOFEMAT)',
    'Remitir reporte ejecutivo de avance quincenal al cliente por WhatsApp',
    'Confirmar horario de firma de escritura con la Notaría Pública asignada',
    'Integrar identificaciones vigentes y actas para apostilla en SGG Yucatán',
    'Completar auditoría preventiva de contratos laborales y expedientes de personal',
    'Verificar vigencia de aviso preventivo registral antes de su vencimiento',
    'Preparar paquete documental completo para permiso de viaje de menor',
    'Elaborar convenio de confidencialidad y propuesta de honorarios profesionales',
  ];

  const tasks: LegalTask[] = Array.from({ length: 44 }, (_, idx) => {
    let estado: TaskStatus = 'Pendiente';
    let offsetDays = 2;
    let prioridad: TaskPriority = 'Media';

    if (idx < 5) {
      estado = idx % 2 === 0 ? 'Pendiente' : 'En progreso';
      offsetDays = -(idx + 1);
      prioridad = 'Alta';
    } else if (idx < 26) {
      estado = idx % 3 === 0 ? 'En progreso' : 'Pendiente';
      offsetDays = (idx - 5) % 14;
      prioridad = offsetDays <= 2 ? 'Alta' : offsetDays <= 6 ? 'Media' : 'Baja';
    } else {
      estado = 'Completada';
      offsetDays = -((idx - 24) % 18);
      prioridad = idx % 2 === 0 ? 'Alta' : 'Media';
    }

    const bindToClient = idx % 7 === 0;
    const exp = cases[idx % cases.length];
    const cli = clients[idx % clients.length];
    const staff = FLEISER_STAFF[idx % FLEISER_STAFF.length];
    const revisada = idx !== 2 && idx !== 4;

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

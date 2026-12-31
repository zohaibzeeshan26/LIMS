export type Role =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'HOD'
  | 'QC_ANALYST'
  | 'LAB_TECHNICIAN'
  | 'MANAGER'
  | 'DEPUTY_MANAGER'
  | 'SHIFT_INCHARGE'
  | 'ASSISTANT_MANAGER'
  | 'TESTING_ANALYST'
  | 'ANALYST'
  | 'DOCUMENTATION_MANAGER'
  | 'DATA_ENTRY_OPERATOR'
  | 'USER';

export type SampleStatus =
  | 'RECEIVED'
  | 'LOGGED'
  | 'PENDING_SUPERVISOR_ASSIGNMENT'
  | 'ASSIGNED_FOR_TESTING'
  | 'ASSIGNED'
  | 'TESTING_IN_PROGRESS'
  | 'REVIEW_PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'ARCHIVED';

export type Priority = 'ROUTINE' | 'URGENT' | 'STAT' | 'STABILITY';

export type LaboratoryType = 'GENERAL' | 'PENICILLIN' | 'CEPHALOSPORIN';

export type LaboratoryAccess = 'GENERAL' | 'PENICILLIN' | 'CEPHALOSPORIN' | 'ALL';

export function getUserLabAccess(
  user: { role?: string; department?: string; email?: string; username?: string; assignedLab?: string } | null | undefined
): LaboratoryAccess {
  if (!user) return 'ALL';

  const role = (user.role || '').toUpperCase();
  // QC Analysts, Administrators, and Managers have full operational access across all 3 laboratories
  if (
    role === 'ADMIN' ||
    role === 'SUPER_ADMIN' ||
    role === 'HOD' ||
    role === 'MANAGER' ||
    role === 'QC_MANAGER' ||
    role === 'DOCUMENTATION_MANAGER'
  ) {
    return 'ALL';
  }

  if (role === 'DEPUTY_MANAGER') {
    if (user.assignedLab) {
      const a = user.assignedLab.toUpperCase();
      if (a.includes('PEN')) return 'PENICILLIN';
      if (a.includes('CEPH') || a.includes('SAF')) return 'CEPHALOSPORIN';
      if (a.includes('GEN')) return 'GENERAL';
    }
    return 'ALL';
  }

  if (
    role === 'ASSISTANT_MANAGER' ||
    role === 'SHIFT_INCHARGE' ||
    role === 'LAB_TECHNICIAN' ||
    role === 'SAMPLE_INTAKE' ||
    role === 'SAMPLE_REGISTRATION' ||
    role === 'SAMPLE_REGISTRATION_ANALYST' ||
    role === 'QC_ANALYST' ||
    role === 'ANALYST' ||
    role === 'TESTING_ANALYST' ||
    role === 'QC_OFFICER'
  ) {
    if (user.assignedLab) {
      const a = user.assignedLab.toUpperCase();
      if (a.includes('PEN')) return 'PENICILLIN';
      if (a.includes('CEPH') || a.includes('SAF')) return 'CEPHALOSPORIN';
    }
    return 'GENERAL';
  }

  const dept = (user.department || '').toLowerCase();
  const email = (user.email || '').toLowerCase();
  const uname = (user.username || '').toLowerCase();

  if (email.includes('pen.analyst') || uname.includes('pen.analyst') || dept === 'penicillin lab' || dept === 'penicillin') {
    return 'PENICILLIN';
  }
  if (
    email.includes('ceph.analyst') ||
    uname.includes('ceph.analyst') ||
    dept === 'cephalosporin lab' ||
    dept === 'cephalosporin' ||
    email.includes('saf.analyst') ||
    dept === 'saf lab'
  ) {
    return 'CEPHALOSPORIN';
  }
  if (email.includes('gen.analyst') || dept === 'general lab') {
    return 'GENERAL';
  }

  if (user.assignedLab) {
    const a = user.assignedLab.toUpperCase();
    if (a.includes('PEN')) return 'PENICILLIN';
    if (a.includes('CEPH') || a.includes('SAF')) return 'CEPHALOSPORIN';
    if (a.includes('GEN')) return 'GENERAL';
  }

  return 'ALL';
}

export const SEMI_BASICS_STAGES = [
  'Raw Material',
  'Vendor Sample',
  'Quarantine Raw Material',
  'RM Retest',
  'Excipient / API',
  'In-Process Bulk',
  'Bulk / Blended Product',
  'Granulation / Blend',
  'Core Tablet',
  'Raw Water',
  'Purified Water',
  'Distilled Water',
  'Cleaning Validation Sample',
  'Other',
] as const;

export const SEMI_BASE_STAGES = SEMI_BASICS_STAGES;

export const FORMULATION_STAGES = [
  'Finished Product',
  'In-Process',
  'Stability Sample',
  'FP Retest',
  'Packaging Material',
  'Coated Product',
  'Filled Product',
  'Finished Formulation',
  'Process Validation Sample',
  'Other',
] as const;

export const SAMPLE_STAGES = [
  'Vendor Sample',
  'Quarantine Raw Material',
  'RM Retest',
  'Raw Material',
  'Finished Product',
  'In-Process',
  'Bulk / Blended Product',
  'Core Tablet',
  'Filled Product',
  'Coated Product',
  'Finished Formulation',
  'Cleaning Validation Sample',
  'Process Validation Sample',
  'Packaging Material',
  'Stability Sample',
  'Raw Water',
  'Purified Water',
  'Distilled Water',
  'Other',
] as const;

export type SampleStage = typeof SAMPLE_STAGES[number];
export type SemiBasicsStage = typeof SEMI_BASICS_STAGES[number];
export type SemiBaseStage = SemiBasicsStage;
export type FormulationStage = typeof FORMULATION_STAGES[number];
export type LabSection = 'semi-base' | 'formulation';

export function getRoutineEscalationInfo(sample: {
  priority?: string | null;
  status?: string | null;
  samplingDate?: string | Date | null;
  createdAt?: string | Date | null;
}) {
  const status = String(sample?.status || '').toUpperCase();
  if (['APPROVED', 'REJECTED', 'ARCHIVED'].includes(status)) {
    return { isEscalatedRoutine: false, daysElapsed: 0, daysRemaining: 5, label: '' };
  }
  const prio = String(sample?.priority || '').toUpperCase();
  if (prio !== 'ROUTINE') {
    return { isEscalatedRoutine: false, daysElapsed: 0, daysRemaining: 0, label: '' };
  }
  const rawDate = sample?.samplingDate || sample?.createdAt;
  if (!rawDate) {
    return { isEscalatedRoutine: false, daysElapsed: 0, daysRemaining: 5, label: '' };
  }
  const regMs = new Date(rawDate).getTime();
  if (isNaN(regMs)) {
    return { isEscalatedRoutine: false, daysElapsed: 0, daysRemaining: 5, label: '' };
  }
  const daysElapsed = Math.floor((Date.now() - regMs) / (24 * 60 * 60 * 1000));
  if (daysElapsed < 2) {
    return { isEscalatedRoutine: false, daysElapsed, daysRemaining: Math.max(0, 5 - daysElapsed), label: '' };
  }
  const daysRemaining = Math.max(0, 5 - daysElapsed);
  const label =
    daysRemaining === 0
      ? 'SLA Due Today (5-Day)'
      : `${daysRemaining} ${daysRemaining === 1 ? 'Day' : 'Days'} Left (5-Day SLA)`;
  return { isEscalatedRoutine: true, daysElapsed, daysRemaining, label };
}

export function isSamplePriorityAlert(sample: any): boolean {
  const status = String(sample?.status || '').toUpperCase();
  if (['APPROVED', 'REJECTED', 'ARCHIVED'].includes(status)) return false;
  const prio = String(sample?.priority || '').toUpperCase();
  if (prio === 'STAT' || prio === 'URGENT') return true;
  return getRoutineEscalationInfo(sample).isEscalatedRoutine;
}

export function getSampleSection(sample: {
  sampleCode?: string | null;
  sampleId?: string | null;
  stageType?: string | null;
  sampleType?: string | null;
  remarks?: string | null;
}): LabSection {
  const code = (sample.sampleCode || sample.sampleId || '').toUpperCase();
  if (code.includes('/SB-') || code.includes('/SB/') || code.includes('/SB')) {
    return 'semi-base';
  }
  if (code.includes('/F-') || code.includes('/F/')) {
    return 'formulation';
  }

  const stage = (sample.stageType || '').toLowerCase();
  const type = (sample.sampleType || '').toLowerCase();
  const remarks = (sample.remarks || '').toLowerCase();

  // Explicit tags
  if (
    stage.includes('[semi basics]') ||
    stage.includes('[semi basic]') ||
    stage.includes('[semi base]') ||
    type.includes('[semi basics]') ||
    type.includes('[semi basic]') ||
    type.includes('[semi base]') ||
    remarks.includes('[semi basics]') ||
    remarks.includes('[semi basic]') ||
    remarks.includes('[semi base]') ||
    stage.includes('semi basics') ||
    stage.includes('semi basic') ||
    stage.includes('semi base') ||
    stage.includes('semi-basics') ||
    stage.includes('semi-basic') ||
    stage.includes('semi-base')
  ) {
    return 'semi-base';
  }
  if (
    stage.includes('[formulation]') ||
    type.includes('[formulation]') ||
    remarks.includes('[formulation]') ||
    stage.includes('formulation')
  ) {
    return 'formulation';
  }

  // Semi Base classifications: Bulk, Core, Granulation, Blend, In-Process, Water, Cleaning, Vendor, Quarantine, Retest, Raw Material
  if (
    stage.includes('bulk') ||
    stage.includes('core') ||
    stage.includes('blend') ||
    stage.includes('granul') ||
    stage.includes('in-process') ||
    stage.includes('inprocess') ||
    stage.includes('vendor') ||
    stage.includes('quarantine') ||
    stage.includes('retest') ||
    stage.includes('raw material') ||
    stage.includes('water') ||
    stage.includes('cleaning') ||
    type.includes('in_process') ||
    type.includes('raw_material') ||
    type.includes('water') ||
    type.includes('environmental')
  ) {
    return 'semi-base';
  }

  // Formulation classifications: Finished, Coated, Filled, Packaging, Stability, Release
  if (
    stage.includes('finish') ||
    stage.includes('coat') ||
    stage.includes('fill') ||
    stage.includes('packag') ||
    stage.includes('stabilit') ||
    stage.includes('process validation') ||
    type.includes('finished_product') ||
    type.includes('stability')
  ) {
    return 'formulation';
  }

  // Default fallback
  return 'semi-base';
}

export type SampleType =
  | 'RAW_MATERIAL'
  | 'IN_PROCESS'
  | 'FINISHED_PRODUCT'
  | 'STABILITY'
  | 'WATER_PURIFIED'
  | 'ENVIRONMENTAL_SWAB'
  | string;

export type TestCategory =
  | 'CHEMICAL'
  | 'PHYSICAL'
  | 'MICROBIOLOGICAL'
  | 'CHROMATOGRAPHY'
  | 'STABILITY';

export type TestStatus =
  | 'PENDING'
  | 'IN_ANALYSIS'
  | 'COMPLETED'
  | 'VERIFIED'
  | 'RETEST_REQUIRED';

export type ResultStatus =
  | 'NOT_TESTED'
  | 'WITHIN_SPEC'
  | 'OUT_OF_SPEC'
  | 'OUT_OF_TREND';

export type InstrumentStatus =
  | 'QUALIFIED'
  | 'CALIBRATION_DUE'
  | 'OUT_OF_SERVICE'
  | 'MAINTENANCE';

export type BatchStatus = 'QUARANTINE' | 'RELEASED' | 'REJECTED' | 'CONDITIONAL';

export interface User {
  id: string;
  email: string;
  username?: string | null;
  fullName: string;
  employeeId: string;
  department: string;
  role: Role;
  isActive?: boolean;
  mustChangePassword?: boolean;
  assignedLab?: string | null;
  allowedLabs?: string[];
  permissions?: string[];
  displayTitle?: string | null;
  showInQuickLogin?: boolean;
  lastLogin?: string | null;
  createdAt?: string;
  updatedAt?: string;
  _count?: {
    accessionedSamples?: number;
    performedTests?: number;
    calibrations?: number;
    submittedSamples?: number;
    assignedSamples?: number;
  };
}

export interface Sample {
  id: string;
  accessionNo?: string | null;
  recordNumber?: string | null;
  sampleId?: string | null;
  sampleCode: string;
  barcode: string;
  materialName: string;
  nomenclature?: string | null;
  stageType?: string | null;
  sampleType: SampleType;
  batchId?: string | null;
  batch?: Batch | null;
  batchLotNumber?: string | null;
  lotNumber?: string | null;
  mfgDate?: string | null;
  expDate?: string | null;
  manufacturingDate?: string | null;
  expiryDate?: string | null;
  submittedBy?: string | null;
  sourceSupplier?: string | null;
  samplingLocation?: string | null;
  samplingDate: string;
  sampledAt?: string | null;
  sampleQty: number;
  quantity?: number | null;
  unit: string;
  quantityUnit?: string | null;
  storageCondition: string;
  priority: Priority;
  laboratory?: LaboratoryType;
  laboratoryType?: LaboratoryType | null;
  status: SampleStatus;
  chainOfCustody?: string | null;
  remarks?: string | null;
  accessionedById?: string | null;
  accessionedBy?: { id: string; fullName: string; employeeId: string; department?: string } | null;
  assignedById?: string | null;
  assignedBy?: { id: string; fullName: string; employeeId?: string; role?: Role } | null;
  assignedToId?: string | null;
  assignedTo?: User | { id: string; fullName: string; employeeId?: string; role?: Role } | null;
  assignedAt?: string | null;
  assignmentNotes?: string | null;
  version?: number;
  tests?: SampleTest[];
  oosIncidents?: any[];
  submissions?: SampleSubmission[];
  createdAt: string;
  updatedAt: string;
}

export function isLoggingAnalyst(role?: Role | string | null): boolean {
  return role === 'ANALYST' || role === 'QC_ANALYST' || role === 'ADMIN';
}

export type SubmissionDestination = 'MICROBIOLOGY' | 'CHEMICAL' | 'PHYSICAL';

export type SubmissionStatus =
  | 'DRAFT'
  | 'REGISTERED'
  | 'SUBMITTED'
  | 'RECEIVED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export interface SampleSubmission {
  id: string;
  sampleId: string;
  sample?: Sample;
  destinationLab: SubmissionDestination;
  submittedById?: string | null;
  submittedBy?: User | null;
  submittedByName: string;
  submissionDate: string;
  status: SubmissionStatus;
  remarks?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface TestSpecification {
  id: string;
  testCode: string;
  name: string;
  category: TestCategory;
  pharmacopeiaMethod: string;
  defaultMinLimit?: number | null;
  defaultMaxLimit?: number | null;
  defaultTarget?: number | null;
  unit?: string | null;
  procedureOverview?: string | null;
  requiresInstrument: boolean;
}

export interface SampleTest {
  id: string;
  sampleId: string;
  sample?: Sample;
  testSpecificationId: string;
  testSpecification: TestSpecification;
  instrumentId?: string | null;
  instrument?: Instrument | null;
  analystId?: string | null;
  analyst?: User | null;
  status: TestStatus;
  minLimit?: number | null;
  maxLimit?: number | null;
  targetValue?: number | null;
  unit?: string | null;
  numericResult?: number | null;
  textResult?: string | null;
  resultStatus: ResultStatus;
  testDate?: string | null;
  completedAt?: string | null;
  rawDataReference?: string | null;
  comments?: string | null;
  sampleCode?: string;
  materialName?: string;
  batchNumber?: string;
}

export interface Instrument {
  id: string;
  equipmentCode: string;
  name: string;
  model: string;
  serialNumber: string;
  manufacturer: string;
  laboratoryRoom: string;
  status: InstrumentStatus;
  lastCalibrationDate?: string | null;
  nextCalibrationDue: string;
  calibrationFrequencyDays: number;
  remarks?: string | null;
  isDueSoon?: boolean;
  isOverdue?: boolean;
  calibrationLogs?: CalibrationLog[];
  _count?: { sampleTests: number; calibrationLogs: number };
}

export interface CalibrationLog {
  id: string;
  instrumentId: string;
  calibrationDate: string;
  calibratedById?: string | null;
  calibratedBy?: User | null;
  certificateNumber: string;
  standardUsed?: string | null;
  passed: boolean;
  nextDue: string;
  remarks?: string | null;
}

export interface Batch {
  id: string;
  batchNumber: string;
  drugProduct: string;
  dosageForm: string;
  batchSize: string;
  manufacturingDate: string;
  expiryDate: string;
  status: BatchStatus;
  releaseDate?: string | null;
  releasedBy?: string | null;
  notes?: string | null;
  samples?: Sample[];
  coa?: CertificateOfAnalysis | null;
}

export interface CertificateOfAnalysis {
  id: string;
  certificateNumber: string;
  batchId: string;
  sampleId?: string | null;
  issuedDate: string;
  authorizedById: string;
  authorizedBy?: User | null;
  status: string;
  remarks?: string | null;
  signatureHash?: string | null;
}

export interface OosIncident {
  id: string;
  incidentNumber: string;
  sampleTestId: string;
  sampleTest?: SampleTest;
  sampleId: string;
  sample?: Sample;
  reportedById: string;
  reportedBy?: User;
  phaseOneStatus: string;
  labErrorConfirmed: boolean;
  rootCauseCategory?: string | null;
  phaseTwoRequired: boolean;
  capaDescription?: string | null;
  qaApprovalStatus: string;
  qaManagerId?: string | null;
  qaManager?: User | null;
  closedAt?: string | null;
  createdAt: string;
}

export interface AuditTrail {
  id: string;
  entityName: string;
  entityId: string;
  action: string;
  performedById?: string | null;
  performedByName: string;
  role: string;
  timestamp: string;
  ipAddress?: string | null;
  reasonForChange?: string | null;
  diffPayload?: string | null;
  performedBy?: User | null;
}

export interface ProductDocument {
  id: string;
  productId: string;
  productName: string;
  productCode: string;
  category: string;
  title: string;
  documentNumber?: string | null;
  versionNumber?: string | null;
  fileName: string;
  fileSize: number;
  mimeType: string;
  filePath?: string;
  version: number;
  versionNotes?: string | null;
  uploadedById?: string | null;
  uploadedByName: string;
  isCurrent: boolean;
  deleteRequested?: boolean;
  deleteRequestedAt?: string | null;
  deleteRequestedById?: string | null;
  deleteRequestedByName?: string | null;
  deleteReason?: string | null;
  deleteStatus?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'DELETED' | null;
  deleteApprovedById?: string | null;
  deleteApprovedByName?: string | null;
  deleteApprovedAt?: string | null;
  deleteRejectionReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  brandName: string;
  genericName: string;
  dosageForm: string;
  strength: string;
  packSize: string;
  laboratory: LaboratoryType | string;
  labName: string;
  atmCode: string;
  version: string;
  status: string;
  specs: string;
  description: string;
  parameters: string[];
  documents?: ProductDocument[];
  currentDocument?: ProductDocument | null;
  totalDocuments?: number;
  createdAt?: string;
  updatedAt?: string;
}

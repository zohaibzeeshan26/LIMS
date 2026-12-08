import fs from 'fs';
import path from 'path';

const MONTH_NAMES = [
  '01_January',
  '02_February',
  '03_March',
  '04_April',
  '05_May',
  '06_June',
  '07_July',
  '08_August',
  '09_September',
  '10_October',
  '11_November',
  '12_December',
];

let cachedStorageRoot: string | null = null;

export function getStorageRoot(): string {
  if (cachedStorageRoot) return cachedStorageRoot;

  const configured = (process.env.LIMS_STORAGE_ROOT || '').trim();
  const fallback = path.resolve(process.cwd(), 'storage');

  if (configured) {
    try {
      const parsed = path.parse(configured);
      // On Windows, check that the drive root (e.g., D:\) exists before creating directories
      if (!parsed.root || fs.existsSync(parsed.root)) {
        fs.mkdirSync(configured, { recursive: true });
        cachedStorageRoot = path.resolve(configured);
        return cachedStorageRoot;
      }
    } catch {
      // Fallback safely if drive is unavailable or read-only
    }
  }

  fs.mkdirSync(fallback, { recursive: true });
  cachedStorageRoot = fallback;
  return cachedStorageRoot;
}

export function sanitizeSegment(raw: string, fallback = 'General'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || fallback).slice(0, 80);
}

export function formatLabFolderName(lab?: string | null): string {
  const upper = String(lab || 'GENERAL').toUpperCase();
  if (upper.includes('PEN')) return 'Penicillin_Lab';
  if (upper.includes('CEPH') || upper.includes('SAF')) return 'Cephalosporin_Lab';
  return 'General_Lab';
}

export function getMasterAtmDir(lab?: string | null, productCodeOrId?: string | null): string {
  const root = getStorageRoot();
  const dir = path.join(
    root,
    '1_Master_Templates',
    formatLabFolderName(lab),
    sanitizeSegment(productCodeOrId || 'product', 'product'),
    'ATM'
  );
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getMasterCalcSheetsDir(lab?: string | null, productCodeOrId?: string | null): string {
  const root = getStorageRoot();
  const dir = path.join(
    root,
    '1_Master_Templates',
    formatLabFolderName(lab),
    sanitizeSegment(productCodeOrId || 'product', 'product'),
    'Calc_Sheets'
  );
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getSampleExecutionDir(
  dateInput: Date | string | undefined,
  lab?: string | null,
  sampleNumber?: string | null
): string {
  const root = getStorageRoot();
  const dt = dateInput ? new Date(dateInput) : new Date();
  const safeDt = isNaN(dt.getTime()) ? new Date() : dt;
  const yyyy = String(safeDt.getFullYear());
  const mmFolder = MONTH_NAMES[safeDt.getMonth()] || '01_January';
  const dir = path.join(
    root,
    '2_Sample_Execution_Records',
    yyyy,
    mmFolder,
    formatLabFolderName(lab),
    sanitizeSegment(sampleNumber || 'sample', 'sample')
  );
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}


import fs from 'fs';
import path from 'path';

export function getStorageRoot(): string {
  const uploadsRoot = path.resolve(process.cwd(), 'uploads');
  fs.mkdirSync(uploadsRoot, { recursive: true });
  return uploadsRoot;
}

export function sanitizeSegment(raw: string, fallback = 'general'): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || fallback).slice(0, 80);
}

export function formatLabFolderName(lab?: string | null): string {
  const upper = String(lab || 'GENERAL').toUpperCase();
  if (upper.includes('PEN')) return 'penicillin';
  if (upper.includes('CEPH') || upper.includes('SAF')) return 'cephalosporin';
  return 'general';
}

export function getMasterAtmDir(lab?: string | null, productCodeOrId?: string | null): string {
  const root = getStorageRoot();
  const dir = path.join(
    root,
    'masters',
    formatLabFolderName(lab),
    sanitizeSegment(productCodeOrId || 'product', 'product')
  );
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getMasterCalcSheetsDir(lab?: string | null, productCodeOrId?: string | null): string {
  const root = getStorageRoot();
  const dir = path.join(
    root,
    'masters',
    formatLabFolderName(lab),
    sanitizeSegment(productCodeOrId || 'product', 'product'),
    'calc_sheets'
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
  const mm = String(safeDt.getMonth() + 1).padStart(2, '0');
  const dir = path.join(
    root,
    'samples',
    `${yyyy}-${mm}`,
    formatLabFolderName(lab),
    sanitizeSegment(sampleNumber || 'sample', 'sample')
  );
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

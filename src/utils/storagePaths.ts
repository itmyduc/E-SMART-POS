/**
 * Unified storage folder constants and path helpers for E-SMART POS.
 *
 * All newly created receipts, backups, images, and exported files target
 * APP_STORAGE_FOLDER ("E-SMART_POS"). LEGACY_STORAGE_FOLDER ("XanhSM_POS")
 * is retained strictly for read-only backward compatibility and optional
 * user-confirmed migration (copy without deleting or overwriting).
 */
export const APP_STORAGE_FOLDER = 'E-SMART_POS';
export const LEGACY_STORAGE_FOLDER = 'XanhSM_POS';
export const BACKUP_SUBFOLDER = 'Backup';
export const BACKUP_DATABASE_SUBFOLDER = 'Database';
export const BACKUP_IMAGES_SUBFOLDER = 'Images';
export const BACKUP_INFO_FILE = 'Backup_Info.json';

export const DEFAULT_BACKUP_FOLDER_LABEL = `Documents/${APP_STORAGE_FOLDER}/${BACKUP_SUBFOLDER}`;
export const LEGACY_BACKUP_FOLDER_LABEL = `Documents/${LEGACY_STORAGE_FOLDER}/${BACKUP_SUBFOLDER}`;
export const DEFAULT_IMAGES_FOLDER_LABEL = `Pictures/${APP_STORAGE_FOLDER}`;

export function formatBackupFolderLabel(rootName?: string | null): string {
  const trimmed = (rootName || '').trim().replace(/[\\/]+$/g, '');
  if (!trimmed) return DEFAULT_BACKUP_FOLDER_LABEL;

  if (
    trimmed === APP_STORAGE_FOLDER ||
    trimmed.endsWith(`/${APP_STORAGE_FOLDER}`)
  ) {
    return `${trimmed}/${BACKUP_SUBFOLDER}`;
  }

  if (
    trimmed === BACKUP_SUBFOLDER ||
    trimmed.endsWith(`/${APP_STORAGE_FOLDER}/${BACKUP_SUBFOLDER}`)
  ) {
    return trimmed;
  }

  if (trimmed === LEGACY_STORAGE_FOLDER) {
    return `${APP_STORAGE_FOLDER}/${BACKUP_SUBFOLDER}`;
  }

  if (trimmed.endsWith(`/${LEGACY_STORAGE_FOLDER}`)) {
    const parent = trimmed.slice(0, -(LEGACY_STORAGE_FOLDER.length + 1));
    return parent
      ? `${parent}/${APP_STORAGE_FOLDER}/${BACKUP_SUBFOLDER}`
      : `${APP_STORAGE_FOLDER}/${BACKUP_SUBFOLDER}`;
  }

  if (trimmed.endsWith(`/${LEGACY_STORAGE_FOLDER}/${BACKUP_SUBFOLDER}`)) {
    return trimmed.replace(
      `${LEGACY_STORAGE_FOLDER}/${BACKUP_SUBFOLDER}`,
      `${APP_STORAGE_FOLDER}/${BACKUP_SUBFOLDER}`
    );
  }

  return `${trimmed}/${APP_STORAGE_FOLDER}/${BACKUP_SUBFOLDER}`;
}

export function isLegacyStorageLabel(label?: string | null): boolean {
  if (!label) return false;
  return label.includes(LEGACY_STORAGE_FOLDER);
}

export function normalizeLegacyBackupFolderLabel(
  label?: string | null
): string {
  if (!label || !label.trim()) return DEFAULT_BACKUP_FOLDER_LABEL;
  const trimmed = label.trim();
  if (trimmed === LEGACY_BACKUP_FOLDER_LABEL) {
    return DEFAULT_BACKUP_FOLDER_LABEL;
  }
  if (isLegacyStorageLabel(trimmed)) {
    return trimmed.replaceAll(LEGACY_STORAGE_FOLDER, APP_STORAGE_FOLDER);
  }
  return trimmed;
}

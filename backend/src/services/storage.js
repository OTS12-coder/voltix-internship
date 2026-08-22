// backend/src/services/storage.js
// ---------------------------------------------------------------------------
// Storage service interface for file attachments.
//
// This module provides a clean abstraction for file storage. The current
// implementation is a no-op metadata recorder because no external storage
// provider (S3, Cloudflare R2, local filesystem, etc.) is configured yet.
//
// To integrate a real provider later:
// 1. Implement the functions below to actually upload files.
// 2. Replace this module's internals without changing any caller code.
// ---------------------------------------------------------------------------

/**
 * Validates a file for attachment.
 * @param {File|Blob} file
 * @returns {{ valid: boolean, error?: string }}
 */
export function validateFile(file) {
  if (!file) return { valid: false, error: 'No file provided.' };
  const maxBytes = 50 * 1024 * 1024; // 50 MB
  if (file.size > maxBytes) return { valid: false, error: 'File exceeds 50 MB limit.' };
  return { valid: true };
}

/**
 * Generates a metadata record for an attached file.
 * In a real implementation, this would also upload the file and return
 * a storage URL or key.
 *
 * @param {File|Blob} file
 * @returns {Promise<{ name: string, size: number, type: string, reference: string }>}
 */
export async function registerAttachment(file) {
  const validation = validateFile(file);
  if (!validation.valid) throw new Error(validation.error);

  const reference = `pending://${Date.now()}-${file.name}`;
  return {
    name: file.name,
    size: file.size,
    type: file.type || 'application/octet-stream',
    reference,
  };
}

/**
 * Removes an attachment reference.
 * No-op until a real storage provider is connected.
 *
 * @param {string} reference
 * @returns {Promise<boolean>}
 */
export async function removeAttachment(reference) {
  return true;
}

/**
 * Lists all attachment references for a task.
 *
 * @param {string} fileReferenceJson
 * @returns {Array<{ name: string, size: number, type: string, reference: string }>}
 */
export function listAttachments(fileReferenceJson) {
  let parsed = {};
  try { parsed = JSON.parse(fileReferenceJson || '{}'); } catch { /* ignore */ }
  if (!Array.isArray(parsed.attachments)) return [];
  return parsed.attachments.map((a) => ({
    name: a.name,
    size: a.size,
    type: a.type,
    reference: a.reference,
  }));
}

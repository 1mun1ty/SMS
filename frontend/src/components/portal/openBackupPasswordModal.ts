/** Dispatched from Sidebar so the floating backup-password modal can open. */
export const OPEN_BACKUP_PASSWORD_EVENT = "sms-open-backup-password";

export function openBackupPasswordModal() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(OPEN_BACKUP_PASSWORD_EVENT));
}

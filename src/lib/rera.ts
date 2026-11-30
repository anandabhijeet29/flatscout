import { DrawerPrefill, ReraProject } from '../types/flatscout';

/**
 * Public list of Karnataka RERA projects that applied for completion. The
 * portal has no per-project URL (details open via a form post), so links
 * point here and the RERA number identifies the project.
 */
export const RERA_COMPLETED_LIST_URL = 'https://rera.karnataka.gov.in/viewAllCompletedProjects';

export function projectToPrefill(project: ReraProject): DrawerPrefill {
  return {
    name: titleCase(project.name),
    builder: titleCase(project.promoter.replace(/^M\/S\.?\s*/i, '')),
    lat: project.lat,
    lng: project.lng,
    reraId: project.reraId,
    ocReceived: project.ocReceived,
    ocDate: project.ocDate,
  };
}

/** RERA lists names in capitals; make them readable ("ROHAN EKANTA" → "Rohan Ekanta"). */
export function titleCase(text: string): string {
  const trimmed = text.trim();
  if (trimmed !== trimmed.toUpperCase()) return trimmed;
  return trimmed.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase());
}

/** "2026-06-18" → "18 Jun 2026". */
export function formatIsoDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

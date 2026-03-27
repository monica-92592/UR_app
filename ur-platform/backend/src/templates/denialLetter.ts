import type { Platform } from '@prisma/client';

type DenialConfig = {
  letterhead?: string;
  contactPhone?: string;
  contactEmail?: string;
  appealRights?: string;
};

export function buildDenialLetter(params: {
  platform: Platform;
  patientRef: string;
  denialReasonCode?: string | null;
  denialReasonText?: string | null;
  appealDeadlineDays?: number;
}): string {
  const cfg = (params.platform.denialLetterConfig ?? {}) as DenialConfig;
  const appeal =
    cfg.appealRights ??
    'You have the right to appeal this determination within the timeframe described in your benefit documents.';

  return `
${cfg.letterhead ?? params.platform.name}

NOTICE OF ADVERSE DETERMINATION (UTILIZATION REVIEW)

Member/Case Reference: ${params.patientRef}

We have completed a review of the requested service. The request is denied.

Reason code: ${params.denialReasonCode ?? 'N/A'}
Clinical basis: ${params.denialReasonText ?? 'See attached criteria.'}

${appeal}

Contact: ${cfg.contactPhone ?? 'N/A'} | ${cfg.contactEmail ?? 'N/A'}
`.trim();
}

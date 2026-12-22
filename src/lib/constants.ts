export const DISCLAIMER =
  'Synthetic / public CMS data demo — XML parsed locally in your browser; not official CMS scoring advice or HIPAA-covered.'

export const SAMPLE_FILES = [
  {
    id: 'at-risk-primary-care.xml',
    label: 'At-risk clinic',
    blurb: '7 measures · 71.7 baseline → 75.3 after 1 patient',
    tone: 'amber',
  },
  {
    id: 'verified-quality.xml',
    label: 'QPP JSON demo',
    blurb: '7 Quality measures · Verified against the CMS converter · Synthetic only',
    tone: 'clinical',
  },
  {
    id: 'submission-blockers.xml',
    label: 'File with errors',
    blurb: '4 issues to fix: cert ID, case minimum, count above eligible, unknown measure',
    tone: 'alert',
  },
  {
    id: 'high-performer.xml',
    label: 'High performer',
    blurb: '8 measures · 80.0 score · 1 measure not listed in 2027',
    tone: 'care',
  },
  {
    id: 'complete-with-pi-ia.xml',
    label: 'Full (PI + IA)',
    blurb: '7 quality + 10 PI (96.0, Level 2 + exclusion) + 2 IA (100) · all sections parsed & scored',
    tone: 'clinical',
  },
] as const

export type SampleFile = (typeof SAMPLE_FILES)[number]

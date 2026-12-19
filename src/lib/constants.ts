export const DISCLAIMER =
  'Synthetic / public CMS data demo — XML parsed locally in your browser; not official CMS scoring advice or HIPAA-covered.'

export const SAMPLE_FILES = [
  {
    id: 'at-risk-primary-care.xml',
    label: 'At-risk primary care',
    blurb: '7 eCQMs · 71.7 baseline → 75.3 after 1 closure',
    tone: 'amber',
  },
  {
    id: 'submission-blockers.xml',
    label: 'Submission blockers',
    blurb: '4 blockers: cert ID, case minimum, NUMER, unknown UUID',
    tone: 'alert',
  },
  {
    id: 'high-performer.xml',
    label: 'High performer',
    blurb: '8 eCQMs · 80.0 composite · 2027 removal shown',
    tone: 'care',
  },
] as const

export type SampleFile = (typeof SAMPLE_FILES)[number]

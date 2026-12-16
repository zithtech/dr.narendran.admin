import { useState } from 'react';

import { SupportNav, type SupportSection } from '../components/SupportNav';
import type { SupportAudience } from '../lib/supportLabels';
import { KnowledgeBaseTab } from './KnowledgeBaseTab';
import { TicketsQueue } from './TicketsQueue';

const HEADINGS: Record<SupportAudience, { title: string; subtitle: string }> = {
  DOCTOR: {
    title: 'Doctor Support',
    subtitle: 'Doctor queries, schedule changes, clinical escalations, and technical assistance.',
  },
  PATIENT: {
    title: 'Patient Support',
    subtitle:
      'Patient triage, consultation assistance, prescription help, and multi-agent incident resolution.',
  },
  ALL: {
    title: 'Support Center',
    subtitle:
      'Unified support workspace for clinic doctors, registered patients, and healthcare staff.',
  },
};

export interface SupportCenterPageProps {
  defaultUserType?: SupportAudience;
}

export function SupportCenterPage({ defaultUserType = 'ALL' }: SupportCenterPageProps) {
  const [section, setSection] = useState<SupportSection>('tickets');
  const [audience, setAudience] = useState<SupportAudience>(defaultUserType);
  const [clicked, setClicked] = useState<SupportSection | SupportAudience | null>(null);
  // Moving between the two support pages in the menu keeps this component mounted.
  const [pageAudience, setPageAudience] = useState(defaultUserType);
  if (pageAudience !== defaultUserType) {
    setPageAudience(defaultUserType);
    setAudience(defaultUserType);
    setClicked(null);
  }

  const View = section === 'tickets' ? TicketsQueue : KnowledgeBaseTab;
  return (
    <View
      key={audience}
      audience={audience}
      {...HEADINGS[audience]}
      nav={
        <SupportNav
          section={section}
          onSectionChange={(next) => {
            setSection(next);
            setClicked(next);
          }}
          audience={audience}
          onAudienceChange={(next) => {
            setAudience(next);
            setClicked(next);
          }}
          focused={clicked}
        />
      }
    />
  );
}

export default SupportCenterPage;

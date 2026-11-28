'use client';

import dynamic from 'next/dynamic';
import type { Contact } from './types';

function SplitLoadingShell() {
  return (
    <div className="flex flex-1 items-center justify-center" style={{ background: 'var(--bg-base)' }}>
      <p className="text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>
        Loading…
      </p>
    </div>
  );
}

const BillSplitView = dynamic(() => import('./BillSplitView'), {
  ssr: false,
  loading: () => <SplitLoadingShell />,
});

type Props = {
  standalone?: boolean;
  contacts?: Contact[];
  userName?: string;
  onBack?: () => void;
};

export default function BillSplitViewClient(props: Props) {
  return <BillSplitView {...props} />;
}

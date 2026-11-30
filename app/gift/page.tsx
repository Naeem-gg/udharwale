import type { Metadata } from 'next';
import GiftPoolViewClient from '@/app/components/GiftPoolViewClient';
import { decodeGiftPool, formatInr, giftPoolProgress } from '@/lib/gift-pool';
import { absoluteUrl } from '@/lib/seo';

type GiftPageProps = {
  searchParams: Promise<{ g?: string | string[] }>;
};

function firstCode(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) || '';
}

export async function generateMetadata({ searchParams }: GiftPageProps): Promise<Metadata> {
  const params = await searchParams;
  const draft = decodeGiftPool(firstCode(params.g));
  const url = absoluteUrl('/gift');

  if (!draft) {
    return {
      title: 'Gift pool',
      description: 'Collect contributions for a gift together — track the goal and who’s put in what.',
      alternates: { canonical: url },
      openGraph: {
        title: 'Gift pool | Udharwale',
        description: 'Collect for a birthday, wedding, or farewell without messy chats.',
        url,
      },
    };
  }

  const progress = giftPoolProgress({
    id: 'meta',
    createdAt: '',
    updatedAt: '',
    ...draft,
  });
  const title = draft.goal
    ? `${draft.title} · ₹${formatInr(progress.raised)} / ₹${formatInr(draft.goal)}`
    : `${draft.title} · ₹${formatInr(progress.raised)} raised`;

  return {
    title,
    description: draft.note || `Contribution pool with ${draft.contributors.length} people.`,
    alternates: { canonical: url },
    robots: { index: false, follow: false },
    openGraph: {
      title: `${title} | Udharwale`,
      description: draft.note || 'Join this gift pool on Udharwale.',
      url,
    },
  };
}

export default function GiftPage() {
  return (
    <main className="fixed inset-0 overflow-hidden" style={{ background: 'var(--bg-raised)' }}>
      <div className="flex h-full justify-center">
        <div
          className="flex h-full w-full max-w-md flex-col"
          style={{
            background: 'var(--bg-base)',
            borderInline: '1px solid var(--border-soft)',
          }}
        >
          <GiftPoolViewClient standalone />
        </div>
      </div>
    </main>
  );
}

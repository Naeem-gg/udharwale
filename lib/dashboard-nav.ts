/** Helpers to keep /dashboard nested screens on the browser history stack. */

export type DashboardTab = 'ledgers' | 'shared' | 'activity' | 'insights' | 'settings';

/** Nested tool inside the Shared hub. */
export type SharedTool = 'trips' | 'split' | 'gift';

export type DashboardNavState = {
  tab: DashboardTab;
  contactId: string | null;
  tripId: string | null;
  tool: SharedTool | null;
};

function parseTool(raw: string | null): SharedTool | null {
  if (raw === 'trips' || raw === 'split' || raw === 'gift') return raw;
  return null;
}

export function readDashboardNav(search = typeof window !== 'undefined' ? window.location.search : ''): DashboardNavState {
  const params = new URLSearchParams(search);
  const tabParam = params.get('tab');
  const tripId = params.get('trip');
  const toolParam = parseTool(params.get('tool'));

  // Legacy trips/split tabs fold into Shared; insights folds into Activity.
  let tab: DashboardTab;
  let tool: SharedTool | null = toolParam;

  if (tabParam === 'insights') {
    tab = 'activity';
  } else if (tabParam === 'trips' || tabParam === 'split') {
    tab = 'shared';
    tool = tool || (tabParam === 'split' ? 'split' : 'trips');
  } else if (
    tabParam === 'shared' ||
    tabParam === 'activity' ||
    tabParam === 'settings' ||
    tabParam === 'ledgers'
  ) {
    tab = tabParam;
  } else if (tripId) {
    tab = 'shared';
    tool = 'trips';
  } else {
    tab = 'ledgers';
  }

  // A trip deep-link always means the trips tool inside Shared.
  if (tripId) {
    tab = 'shared';
    tool = 'trips';
  }

  return {
    tab,
    contactId: params.get('contact'),
    tripId,
    tool: tab === 'shared' ? tool : null,
  };
}

export function buildDashboardPath({
  tab = 'ledgers',
  contactId = null,
  tripId = null,
  tool = null,
}: Partial<DashboardNavState> = {}) {
  const params = new URLSearchParams();
  if (tab !== 'ledgers') params.set('tab', tab);
  if (contactId) params.set('contact', contactId);
  if (tripId) params.set('trip', tripId);
  if (tab === 'shared' && tool) params.set('tool', tool);
  const q = params.toString();
  return q ? `/dashboard?${q}` : '/dashboard';
}

export function pushDashboardNav(state: Partial<DashboardNavState> & { tab?: DashboardTab }) {
  if (typeof window === 'undefined') return;
  const current = readDashboardNav();
  const next: DashboardNavState = {
    tab: state.tab ?? current.tab,
    contactId: state.contactId === undefined ? current.contactId : state.contactId,
    tripId: state.tripId === undefined ? current.tripId : state.tripId,
    tool: state.tool === undefined ? current.tool : state.tool,
  };

  // Opening a ledger chat leaves shared tools; opening a trip opens Shared → trips
  if (next.contactId) {
    next.tab = 'ledgers';
    next.tripId = null;
    next.tool = null;
  }
  if (next.tripId) {
    next.tab = 'shared';
    next.tool = 'trips';
    next.contactId = null;
  }
  if (next.tab !== 'shared') {
    next.tool = null;
  }

  const path = buildDashboardPath(next);
  window.history.pushState({ __uwNav: true, ...next }, '', path);
}

export function replaceDashboardNav(state: Partial<DashboardNavState> & { tab?: DashboardTab }) {
  if (typeof window === 'undefined') return;
  const current = readDashboardNav();
  const next: DashboardNavState = {
    tab: state.tab ?? current.tab,
    contactId: state.contactId === undefined ? current.contactId : state.contactId,
    tripId: state.tripId === undefined ? current.tripId : state.tripId,
    tool: state.tool === undefined ? current.tool : state.tool,
  };

  if (next.contactId) {
    next.tab = 'ledgers';
    next.tripId = null;
    next.tool = null;
  }
  if (next.tripId) {
    next.tab = 'shared';
    next.tool = 'trips';
    next.contactId = null;
  }
  if (next.tab !== 'shared') {
    next.tool = null;
  }

  const path = buildDashboardPath(next);
  window.history.replaceState({ __uwNav: true, ...next }, '', path);
}

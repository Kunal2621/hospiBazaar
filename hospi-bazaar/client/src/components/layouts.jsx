import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { buildQueryKey, scopeKeyFor } from '../query.js';
import { Cross } from 'lucide-react';
import { Link, NavLink, Navigate, Outlet, matchPath, useLocation, useNavigate } from 'react-router-dom';
import {
 Activity, ArrowLeft, BarChart3, Building2, ClipboardList, FileText, FolderTree, Heart, History, LayoutDashboard, LogOut, Menu, MessagesSquare, Package, ReceiptText, Scale, Settings, ShieldCheck, ShoppingCart, Store, UserCog, UserPlus, Users, Wallet, Wrench, X,
} from 'lucide-react';
import { useAuth, homeFor } from '../auth.jsx';
import { Alert, Loading, useToast } from './ui.jsx';
import { api } from '../api.js';
import { useLoad } from '../lib.js';
import { NotificationBell } from './common.jsx';
import ErrorBoundary from './errors/ErrorBoundary.jsx';
import { ErrorState } from './errors/ErrorState.jsx';

export function Brand({ to = '/' }) {
  return (
    <Link to={to} className="brand" aria-label="Hospi Bazaar home">
      <img src="/hospi-logo.png" alt="Hospi Bazaar" width="720" height="262" />
    </Link>
  );
}

function HospitalIdentity({ user }) {
  // Reuse the profile loaded by Overview when navigating between hospital screens.
  const { data } = useQuery({
    queryKey: buildQueryKey('/hospitals/me', scopeKeyFor(user)),
    enabled: false,
  });
  return <div className="overview-identity">
    <strong>{data?.hospital?.hospital_name || 'Hospital Portal'}</strong>
    {data?.hospital?.city && <small>{data.hospital.city} · Hospital Portal</small>}
  </div>;
}

/* ---------------- Route titles ---------------- */
const ROUTE_TITLES = [
  ['/', 'Hospi Bazaar — Healthcare Procurement Platform'],
  ['/marketplace', 'Marketplace — Hospi Bazaar'],
  ['/login', 'Sign in — Hospi Bazaar'],
  ['/forgot-password', 'Forgot password — Hospi Bazaar'],
  ['/reset-password', 'Reset password — Hospi Bazaar'],
  ['/verify-email', 'Verify email — Hospi Bazaar'],
  ['/register/hospital', 'Register hospital — Hospi Bazaar'],
  ['/register', 'Register — Hospi Bazaar'],
  ['/register/supplier', 'Apply as supplier — Hospi Bazaar'],
  ['/account', 'Account — Hospi Bazaar'],
  ['/hospital', 'Hospital overview — Hospi Bazaar'],
  ['/hospital/cart', 'Cart — Hospi Bazaar'],
  ['/hospital/compare', 'Compare products — Hospi Bazaar'],
  ['/hospital/rfqs/new', 'New RFQ — Hospi Bazaar'],
  ['/hospital/rfqs', 'RFQs and quotations — Hospi Bazaar'],
  ['/hospital/negotiations', 'Negotiations — Hospi Bazaar'],
  ['/hospital/orders', 'Orders — Hospi Bazaar'],
  ['/hospital/reports', 'Reports — Hospi Bazaar'],
  ['/hospital/team', 'Team — Hospi Bazaar'],
  ['/hospital/warranty', 'Warranty — Hospi Bazaar'],
  ['/hospital/service/new', 'New service request — Hospi Bazaar'],
  ['/hospital/service', 'Service requests — Hospi Bazaar'],
  ['/supplier', 'Supplier overview — Hospi Bazaar'],
  ['/supplier/products/new', 'Add product — Hospi Bazaar'],
  ['/supplier/products', 'Products — Hospi Bazaar'],
  ['/supplier/rfqs', 'RFQs and quotations — Hospi Bazaar'],
  ['/supplier/negotiations', 'Negotiations — Hospi Bazaar'],
  ['/supplier/orders', 'Orders — Hospi Bazaar'],
  ['/supplier/reports', 'Reports — Hospi Bazaar'],
  ['/supplier/warranty', 'Warranty — Hospi Bazaar'],
  ['/supplier/service', 'Service requests — Hospi Bazaar'],
  ['/admin', 'Admin panel — Hospi Bazaar'],
  ['/admin/suppliers', 'Supplier verification — Hospi Bazaar'],
  ['/admin/hospitals', 'Hospital verification — Hospi Bazaar'],
  ['/admin/products', 'Product approval — Hospi Bazaar'],
  ['/admin/categories', 'Categories — Hospi Bazaar'],
  ['/admin/orders', 'Orders — Hospi Bazaar'],
  ['/admin/analytics', 'Analytics — Hospi Bazaar'],
  ['/admin/supplier-performance', 'Supplier performance — Hospi Bazaar'],
  ['/admin/reports', 'Reports — Hospi Bazaar'],
  ['/admin/manual', 'Manual orders — Hospi Bazaar'],
  ['/admin/payouts', 'Supplier payouts — Hospi Bazaar'],
  ['/admin/disputes', 'Disputes — Hospi Bazaar'],
  ['/admin/users', 'Users — Hospi Bazaar'],
  ['/admin/audit-logs', 'Audit logs — Hospi Bazaar'],
  ['/admin/settings', 'Settings — Hospi Bazaar'],
];

function titleFor(pathname) {
  if (pathname.startsWith('/products/')) return 'Product details — Hospi Bazaar';
  const exact = ROUTE_TITLES.find(([p]) => p === pathname);
  if (exact) return exact[1];
  const prefix = ROUTE_TITLES.filter(([p]) => p !== '/' && pathname.startsWith(`${p}/`)).sort((a, b) => b[0].length - a[0].length)[0];
  return prefix ? prefix[1] : 'Hospi Bazaar — Healthcare Procurement Platform';
}

export function useRouteTitle(pathname) {
  useEffect(() => {
    document.title = titleFor(pathname);
  }, [pathname]);
}

/* ---------------- Public site ---------------- */
const LANDING_SECTIONS = [
  ['for-hospitals', 'For Hospitals'],
  ['for-suppliers', 'For Suppliers'],
  ['faqs', 'FAQs'],
];

function LandingNavLinks({ onNavigate }) {
  return (
    <>
      <Link to="/marketplace" className="site-nav__link" onClick={onNavigate}>Marketplace</Link>
      {LANDING_SECTIONS.map(([id, label]) => (
        <a key={id} href={`#${id}`} className="site-nav__link" onClick={onNavigate}>{label}</a>
      ))}
    </>
  );
}


function PublicNavLinks({ isLanding, user, onNavigate }) {
  return <>
    {isLanding ? <LandingNavLinks onNavigate={onNavigate} /> :
      <Link to="/marketplace" className="site-nav__link" onClick={onNavigate}>Browse products</Link>}
    {!isLanding && !user &&
      <Link to="/register/supplier" className="site-nav__link" onClick={onNavigate}>Sell on Hospi Bazaar</Link>}
    {user ? <Link to={homeFor(user)} className="btn" onClick={onNavigate}>Open your workspace</Link> :
      <Link to="/login" className="btn btn--quiet" onClick={onNavigate}>Sign in</Link>}
    {!isLanding && !user && <Link to="/register" className="btn" onClick={onNavigate}>Register</Link>}
  </>;
}

export function PublicLayout() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleRef = useRef(null);
  const drawerRef = useRef(null);
  const closeMenu = () => {
    setMenuOpen(false);
    toggleRef.current?.focus();
  };
  const isLanding = pathname === '/';
  useRouteTitle(pathname);
  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector('.toast-content')?.scrollTo(0, 0);
    setMenuOpen(false);
    if (!isLanding || !window.location.hash) return undefined;
    const frame = requestAnimationFrame(() => {
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname, isLanding]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    requestAnimationFrame(() => drawerRef.current?.querySelector('a, button')?.focus());
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        requestAnimationFrame(() => toggleRef.current?.focus());
      }
    };
    const desktop = window.matchMedia('(min-width: 801px)');
    const onDesktop = event => { if (event.matches) setMenuOpen(false); };
    desktop.addEventListener('change', onDesktop);
    document.addEventListener('keydown', onKey);
    return () => {
      desktop.removeEventListener('change', onDesktop);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);
  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="site-header">
        <div className="site-header__inner wrap">
          <Brand />
          <nav className="site-nav" aria-label="Main">
            <div className="site-nav__desktop">
              <PublicNavLinks isLanding={isLanding} user={user} />
            </div>
            <button ref={toggleRef} type="button" className="icon-button site-nav__toggle"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={menuOpen} aria-controls={menuOpen ? 'public-mobile-nav' : undefined}
              onClick={() => setMenuOpen(open => !open)}>
              {menuOpen ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
            </button>
          </nav>
        </div>
        {menuOpen && (
          <nav id="public-mobile-nav" ref={drawerRef} className="site-nav__drawer" aria-label="Mobile menu">
            <div className="wrap site-nav__drawer-inner">
              <PublicNavLinks isLanding={isLanding} user={user} onNavigate={closeMenu} />
            </div>
          </nav>
        )}
      </header>
      <main id="main-content" tabIndex={-1}><ErrorBoundary embedded><Outlet /></ErrorBoundary></main>
      <footer className={isLanding ? 'site-footer site-footer--landing' : 'site-footer'}>
        <div className={`site-footer__inner ${isLanding ? 'hb-home-wrap' : 'wrap'}`}>
          <div>
            <Brand />
            <p className="muted small" style={{ marginTop: '0.75rem' }}>Structured procurement for hospital furniture and medical equipment.</p>
          </div>
          <div>
            <p className="site-footer__title">For hospitals</p>
            <ul className="site-footer__list">
              <li><Link to="/marketplace">Browse products</Link></li>
              <li><Link to="/register/hospital">Register your hospital</Link></li>
              <li>{isLanding ? <a href="#compare-quotes">Compare quotes</a> : <Link to="/login">Sign in</Link>}</li>
            </ul>
          </div>
          <div>
            <p className="site-footer__title">For suppliers</p>
            <ul className="site-footer__list">
              <li><Link to="/register/supplier">Apply as a supplier</Link></li>
              {isLanding ? (
                <>
                  <li><a href="#for-suppliers">Supplier workflow</a></li>
                  <li><a href="#supplier-faqs">Supplier FAQs</a></li>
                </>
              ) : <li><Link to="/login">Sign in</Link></li>}
            </ul>
          </div>
          {isLanding && (
            <div>
              <p className="site-footer__title">Account</p>
              <ul className="site-footer__list">
                <li>{user ? <Link to={homeFor(user)}>Open your workspace</Link> : <Link to="/login">Sign in</Link>}</li>
                <li><Link to="/marketplace?category=hospital-furniture">Hospital Furniture</Link></li>
                <li><Link to="/marketplace?category=medical-equipment">Medical Equipment</Link></li>
              </ul>
            </div>
          )}
          <div className="site-footer__fine"><p>© {new Date().getFullYear()} HospiBazaar. All rights reserved.</p><p>Made with ♥ by the HospiBazaar team</p></div>
        </div>
      </footer>
    </>
  );
}

/* ---------------- Signed-in shell ---------------- */
export const HOSPITAL_BUYERS = ['hospital_admin', 'purchase_manager', 'purchase_executive'];
const HOSPITAL_REPORT_ROLES = ['hospital_admin', 'purchase_manager'];
const SUPPLIER_REPORT_ROLES = ['owner', 'operations'];

function hospitalPageTitle(pathname) {
  const [, , section, record] = pathname.split('/');
  switch (section) {
    case 'favorites': return 'Favorites';
    case 'cart': return 'Cart & Checkout';
    case 'compare': return 'Compare Products';
    case 'transport': return record === 'new' ? 'Discuss Transport' : record ? 'Transport Conversation' : 'Transport Conversations';
    case 'rfqs': return record === 'new' ? 'New RFQ' : record ? 'RFQ Detail' : 'Hospital RFQs';
    case 'negotiations': return record ? 'Negotiation Detail' : 'Negotiations';
    case 'orders': return record ? 'Order Detail' : 'Hospital Orders';
    case 'service': return record === 'new' ? 'New Service Ticket' : record ? 'Service Detail' : 'Service Tickets';
    case 'warranty': return 'Warranty Registry';
    case 'reports': return 'Procurement Reports';
    case 'team': return 'Hospital Team';
    default: return 'Hospital Overview';
  }
}

function hospitalHeaderAction(pathname, role) {
  const [, , section, record] = pathname.split('/');
  const buyer = HOSPITAL_BUYERS.includes(role);
  if (section === 'negotiations' && !record) return ['/hospital/rfqs', 'View RFQs'];
  if (buyer && section === 'orders' && !record) return ['/hospital/cart', 'Cart'];
  return null;
}

function supplierPageTitle(pathname) {
  const [, , section, record] = pathname.split('/');
  return {
    verification: 'Supplier Verification', products: record === 'new' ? 'Add Product' : record ? 'Edit Product' : 'Products',
    rfqs: record ? 'RFQ Detail' : 'Incoming RFQs', negotiations: record ? 'Negotiation Detail' : 'Negotiations',
    transport: record ? 'Transport Conversation' : 'Transport Conversations',
    orders: record ? 'Order Detail' : 'Orders & Dispatch', warranty: 'Warranty Claims',
    service: record ? 'Service Detail' : 'Service Tickets', reports: 'Reports (IST)', wallet: 'Supplier Wallet',
  }[section] || 'Supplier Overview';
}

const NAV = {
  hospital_user: {
    title: 'My Hospital',
    items: [
      { to: '/hospital', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/marketplace', label: 'Marketplace', icon: Store },
      { to: '/hospital/favorites', label: 'Favorites', icon: Heart },
      { to: '/hospital/cart', label: 'Cart & Checkout', icon: ShoppingCart, hospitalRoles: HOSPITAL_BUYERS },
      { to: '/hospital/rfqs', label: 'RFQs', icon: FileText },
      { to: '/hospital/negotiations', label: 'Negotiations', icon: MessagesSquare, hospitalRoles: HOSPITAL_BUYERS },
      { to: '/hospital/transport', label: 'Transport', icon: MessagesSquare, hospitalRoles: HOSPITAL_BUYERS },
      { to: '/hospital/orders', label: 'Orders', icon: ReceiptText },
      { to: '/hospital/warranty', label: 'Warranty', icon: ShieldCheck },
      { to: '/hospital/service', label: 'Service requests', icon: Wrench },
      { to: '/hospital/reports', label: 'Reports', icon: BarChart3, hospitalRoles: HOSPITAL_REPORT_ROLES },
      { to: '/hospital/team', label: 'Team', icon: UserPlus, hospitalRoles: ['hospital_admin'] },
    ],
  },
  supplier_user: {
    title: 'My Business',
    items: [
      { to: '/supplier', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/supplier/verification', label: 'Verification', icon: ShieldCheck },
      { to: '/supplier/products', label: 'Products', icon: Package },
      { to: '/supplier/rfqs', label: 'Incoming RFQs', icon: FileText },
      { to: '/supplier/negotiations', label: 'Negotiations', icon: MessagesSquare },
      { to: '/supplier/transport', label: 'Transport', icon: MessagesSquare },
      { to: '/supplier/orders', label: 'Orders & Dispatch', icon: ReceiptText },
      { to: '/supplier/warranty', label: 'Warranty Claims', icon: ShieldCheck },
      { to: '/supplier/wallet', label: 'Wallet', icon: Wallet },
      { to: '/supplier/service', label: 'Service Tickets', icon: Wrench },
      { to: '/supplier/reports', label: 'Reports (IST)', icon: BarChart3, supplierRoles: SUPPLIER_REPORT_ROLES },
      { to: '/account', label: 'Security & Account', icon: UserCog },
    ],
  },
  admin: {
    title: 'Admin Panel',
    items: [
      { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/admin/suppliers', label: 'Suppliers Queue', icon: ShieldCheck, adminRoles: ['super_admin', 'verifier', 'support'] },
      { to: '/admin/hospitals', label: 'Hospitals Queue', icon: ShieldCheck, adminRoles: ['super_admin', 'verifier', 'support'] },
      { to: '/admin/products', label: 'Product Approvals', icon: Package, adminRoles: ['super_admin', 'catalog_manager'] },
      { to: '/admin/categories', label: 'Categories', icon: FolderTree, adminRoles: ['super_admin', 'catalog_manager'] },
      { to: '/admin/orders', label: 'Orders', icon: ReceiptText },
      { to: '/admin/manual', label: 'Manual Orders', icon: ClipboardList, adminRoles: ['super_admin', 'support'] },
      { to: '/admin/wallet', label: 'Wallet operations', icon: Wallet, adminRoles: ['super_admin', 'support'] },
      { to: '/admin/payouts', label: 'Payouts', icon: Wallet, adminRoles: ['super_admin', 'support'] },
      { to: '/admin/disputes', label: 'Disputes', icon: Scale, adminRoles: ['super_admin', 'support'] },
      { to: '/admin/service', label: 'External Equipment Service', icon: Wrench, adminRoles: ['super_admin', 'support'] },
      { to: '/admin/analytics', label: 'Analytics', icon: Activity, adminRoles: ['super_admin', 'support'] },
      { to: '/admin/supplier-performance', label: 'Supplier SLA', icon: ShieldCheck, adminRoles: ['super_admin', 'support'] },
      { to: '/admin/reports', label: 'Reports (IST)', icon: BarChart3, adminRoles: ['super_admin', 'support'] },
      { to: '/admin/users', label: 'Users & Roles', icon: Users, adminRoles: ['super_admin'] },
      { to: '/admin/audit-logs', label: 'Audit Logs', icon: History, adminRoles: ['super_admin'] },
      { to: '/admin/settings', label: 'Settings', icon: Settings, adminRoles: ['super_admin'] },
    ],
  },
};

export function canAccessItem(user, item) {
  if (item.superOnly && user.adminRole !== 'super_admin') return false;
  if (item.adminRoles && user.adminRole !== 'super_admin' && !item.adminRoles.includes(user.adminRole)) return false;
  if (item.hospitalRoles && !item.hospitalRoles.includes(user.hospitalRole)) return false;
  if (item.supplierRoles && !item.supplierRoles.includes(user.supplierRole)) return false;
  return true;
}

export function RequireRole({ hospitalRoles, supplierRoles, adminRoles, children }) {
  const { user } = useAuth();
  if (!user) return null;
  const allowed = canAccessItem(user, { hospitalRoles, supplierRoles, adminRoles });
  if (!allowed) {
    return <ErrorState statusCode={403} primaryAction={{ to: homeFor(user), label: 'Return to dashboard' }} />;
  }
  return children || <Outlet />;
}

const ROLE_TEXT = {
  hospital_admin: 'Hospital admin', purchase_manager: 'Purchase manager', purchase_executive: 'Purchase executive',
  doctor: 'Doctor', biomedical_engineer: 'Biomedical engineer',
  owner: 'Owner', sales: 'Sales', operations: 'Operations', service: 'Service',
  super_admin: 'Super admin', verifier: 'Verifier', catalog_manager: 'Catalogue manager', support: 'Support',
};

export function RequireType({ type }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="wrap" style={{ paddingBlock: '3rem' }}><Loading /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.type !== type) return <Navigate to={homeFor(user)} replace />;
  return <AppShell />;
}

/** Pages every signed-in person can open, whatever their type (for example Account). */
export function RequireUser() {
  const { user, loading } = useAuth();
  if (loading) return <div className="wrap" style={{ paddingBlock: '3rem' }}><Loading /></div>;
  if (!user) return <Navigate to="/login" replace />;
  return <AppShell />;
}

function VerifyEmailBanner() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  // Looks again whenever the person comes back to this tab, so confirming in another tab clears the banner.
  useEffect(() => {
    if (!user || user.type === 'admin' || user.emailVerified) return undefined;
    const again = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [user, refresh]);
  if (!user || user.type === 'admin' || user.emailVerified) return null;

  async function resend() {
    setBusy(true);
    try { await api('/auth/resend-verification', { method: 'POST' }); toast(`Email sent to ${user.email}`); }
    catch (e) { toast(e.message, 'bad'); }
    finally { setBusy(false); }
  }
  return (
    <div style={{ marginBottom: '1rem' }}>
      <Alert kind="warn">
        Confirm your email address. We sent a link to <strong>{user.email}</strong>.{' '}
        <button type="button" className="text-button" onClick={resend} disabled={busy}>{busy ? 'Sending…' : 'Send it again'}</button>
      </Alert>
    </div>
  );
}

const ADMIN_PAGE_TITLES = {
  '/admin': 'Admin Overview',
  '/admin/suppliers': 'Suppliers Verification Queue',
  '/admin/hospitals': 'Hospitals Verification Queue',
  '/admin/products': 'Product Approvals',
  '/admin/categories': 'Categories',
  '/admin/orders': 'Platform Orders',
  '/admin/manual': 'Manual Orders',
  '/admin/payouts': 'Supplier Payouts',
  '/admin/service': 'External Equipment Service',
  '/admin/wallet': 'Wallet Operations',
  '/admin/disputes': 'Disputes & Escalations',
  '/admin/analytics': 'Platform Analytics',
  '/admin/supplier-performance': 'Supplier Performance',
  '/admin/reports': 'Admin Reports (IST)',
  '/admin/users': 'Users & Roles',
  '/admin/audit-logs': 'Audit Logs (IST)',
  '/admin/settings': 'Platform Settings',
};

const ADMIN_PAGE_LINKS = {
  '/admin/suppliers': ['/admin/hospitals', 'Hospitals Queue'],
  '/admin/hospitals': ['/admin/suppliers', 'Suppliers Queue'],
  '/admin/orders': ['/admin/manual', '+ Manual Order'],
  '/admin/manual': ['/admin/orders', 'All Orders'],
  '/admin/payouts': ['/admin/orders', 'Orders'],
  '/admin/products': ['/admin', 'Overview'],
  '/admin/categories': ['/admin', 'Overview'],
  '/admin/disputes': ['/admin', 'Overview'],
  '/admin/supplier-performance': ['/admin', 'Overview'],
  '/admin/users': ['/admin', 'Overview'],
  '/admin/audit-logs': ['/admin', 'Overview'],
  '/admin/settings': ['/admin', 'Overview'],
};

function PanelBackLink({ to, label }) {
  return (
    <Link to={to} className="btn btn--quiet btn--small hb-panel-back" aria-label={`Back to ${label}`}>
      <ArrowLeft size={16} aria-hidden />
      <span className="hb-panel-back__label">{label}</span>
    </Link>
  );
}

function AppShell() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const supplierProfile = useLoad(user.type === 'supplier_user' ? '/suppliers/me' : null);
  const supplierLocked = user.type === 'supplier_user' &&
    (supplierProfile.data?.verification?.verification_status !== 'verified' ||
     supplierProfile.data?.supplier?.account_status === 'suspended');
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.matchMedia('(max-width: 900px)').matches : false));
  const sideRef = useRef(null);
  const menuToggleRef = useRef(null);
  useRouteTitle(pathname);
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    const el = sideRef.current;
    if (!el) return;
    el.inert = Boolean(isMobile && !open);
  }, [isMobile, open]);
  useEffect(() => {
    if (!open || !isMobile) return undefined;
    requestAnimationFrame(() => sideRef.current?.querySelector('a, button')?.focus());
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        requestAnimationFrame(() => menuToggleRef.current?.focus());
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, isMobile]);

  const hospitalPanel = user.type === 'hospital_user' && /^\/hospital(?:\/|$)/.test(pathname);
  const hospitalOverview = pathname.replace(/\/$/, '') === '/hospital';
  const nav = NAV[user.type];
  const role = user.type === 'admin' ? user.adminRole : user.type === 'supplier_user' ? user.supplierRole : user.hospitalRole;

  const supplierPanel = user.type === 'supplier_user' && /^\/supplier(?:\/|$)/.test(pathname);
  const adminPanel = user.type === 'admin' && /^\/admin(?:\/|$)/.test(pathname);
  const adminPath = pathname.replace(/\/$/, '');
  const adminTitle = ADMIN_PAGE_TITLES[adminPath] ||
    (adminPath.startsWith('/admin/orders/') ? 'Order Detail' : adminPath.startsWith('/admin/service/') ? 'Service Detail' : '');
  const adminQueuePath = nav.items.find((item) =>
    ['/admin/suppliers', '/admin/hospitals', '/admin/products'].includes(item.to) && canAccessItem(user, item)
  )?.to;
  const adminLink = ADMIN_PAGE_LINKS[adminPath] || (adminPath.startsWith('/admin/orders/') ? ['/admin/orders', 'Back'] : null);
  const visibleAdminLink = adminPanel && adminLink && nav.items.some((item) => item.to === adminLink[0] && canAccessItem(user, item));
  const panelTitle = hospitalPanel ? hospitalPageTitle(pathname) : supplierPanel ? supplierPageTitle(pathname) : '';
  const supplierCompany = supplierProfile.data?.supplier;
  const allowSupplierPath = pathname.replace(/\/$/, '') === '/supplier/verification';
  const supplierCanAdd = supplierPanel && !supplierLocked;
  const matches = (path) => Boolean(matchPath({ path, end: true }, pathname));
  const canBuy = HOSPITAL_BUYERS.includes(role);
  const canManageService = adminPanel && ['super_admin', 'support'].includes(role);
  const isAdminOrderDetail = adminPanel && matches('/admin/orders/:id');
  const adminOverviewBack = visibleAdminLink && adminLink[0] === '/admin' &&
    nav.items.some(item => item.to === adminPath && canAccessItem(user, item));
  const transportDetail = (base) => matches(`${base}/transport/:id`) && !matches(`${base}/transport/new`);
  let panelBack = null;
  if (hospitalPanel) {
    if (matches('/hospital/rfqs') || matches('/hospital/orders') || matches('/hospital/service') || matches('/hospital/favorites') ||
        (canBuy && (matches('/hospital/negotiations') || matches('/hospital/cart'))) ||
        (role === 'hospital_admin' && matches('/hospital/team'))) {
      panelBack = { to: '/hospital', label: 'Overview' };
    } else if (matches('/hospital/rfqs/:id') && (!matches('/hospital/rfqs/new') || canBuy)) {
      panelBack = { to: '/hospital/rfqs', label: 'RFQs' };
    } else if (matches('/hospital/compare')) {
      panelBack = { to: '/marketplace', label: 'Marketplace' };
    } else if (matches('/hospital/orders/:id')) {
      panelBack = { to: '/hospital/orders', label: 'Orders' };
    } else if (transportDetail('/hospital')) {
      panelBack = { to: '/hospital/transport', label: 'Transport' };
    } else if (matches('/hospital/negotiations/:id') && HOSPITAL_BUYERS.includes(role)) {
      panelBack = { to: '/hospital/negotiations', label: 'Negotiations' };
    } else if (matches('/hospital/service/:id')) {
      panelBack = { to: '/hospital/service', label: 'Service' };
    }
  } else if (supplierPanel && !supplierLocked) {
    if (matches('/supplier/orders') || matches('/supplier/negotiations') || matches('/supplier/service') || matches('/supplier/products') || matches('/supplier/rfqs')) {
      panelBack = { to: '/supplier', label: 'Overview' };
    } else if (matches('/supplier/products/:id')) {
      panelBack = { to: '/supplier/products', label: 'Products' };
    } else if (matches('/supplier/rfqs/:id')) {
      panelBack = { to: '/supplier/rfqs', label: 'RFQs' };
    } else if (matches('/supplier/orders/:id')) {
      panelBack = { to: '/supplier/orders', label: 'Orders' };
    } else if (transportDetail('/supplier')) {
      panelBack = { to: '/supplier/transport', label: 'Transport' };
    } else if (matches('/supplier/negotiations/:id')) {
      panelBack = { to: '/supplier/negotiations', label: 'Negotiations' };
    } else if (matches('/supplier/service/:id')) {
      panelBack = { to: '/supplier/service', label: 'Service' };
    }
  } else if (adminOverviewBack) {
    panelBack = { to: '/admin', label: 'Overview' };
  } else if (isAdminOrderDetail && visibleAdminLink) {
    panelBack = { to: '/admin/orders', label: 'Orders' };
  } else if (canManageService && matches('/admin/service')) {
    panelBack = { to: '/admin', label: 'Overview' };
  } else if (canManageService && matches('/admin/service/:id')) {
    panelBack = { to: '/admin/service', label: 'Service' };
  }
  const hospitalAction = hospitalPanel ? hospitalHeaderAction(pathname, role) : null;
  return (
    <div data-ui="portal" className={hospitalPanel ? "shell shell--hospital-panel" : supplierPanel ? "shell shell--supplier-panel" : adminPanel ? "shell shell--admin-panel" : "shell"}>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <div className={`shell__scrim${open ? ' is-open' : ''}`} onClick={() => setOpen(false)} aria-hidden />
      <aside id="app-sidebar" ref={sideRef} className={`shell__side${open ? ' is-open' : ''}`} aria-label="Sidebar" aria-hidden={isMobile && !open ? 'true' : undefined}>
        {hospitalPanel ? <>
          <Link to="/hospital" className="hospital-brand"><Cross aria-hidden size={28} />HospiBazaar</Link>
          <HospitalIdentity user={user} />
        </> : supplierPanel ? <>
          <Link to="/supplier" className="hospital-brand"><Cross aria-hidden size={28} />HospiBazaar</Link>
          <div className="overview-identity"><strong>{supplierCompany?.company_name || 'Supplier Portal'}</strong>
            {supplierCompany?.city && <small>{supplierCompany.city}{supplierCompany.state && `, ${supplierCompany.state}`} · Supplier Portal</small>}
          </div>
        </> : adminPanel ? <>
          <div className="admin-sidebar-brand">
            <Link to="/admin" className="hospital-brand"><Cross aria-hidden size={28} />HospiBazaar</Link>
            {isMobile && <button className="icon-button" type="button" aria-label="Close navigation" onClick={() => {
              setOpen(false);
              requestAnimationFrame(() => menuToggleRef.current?.focus());
            }}><X size={18} aria-hidden /></button>}
          </div>
          <div className="overview-identity"><strong>Admin Operations</strong><small>Platform Control Plane</small></div>
        </> : <Brand to={homeFor(user)} />}
        <nav className="shell__nav" aria-label={nav.title}>
          {!panelTitle && !adminPanel && <span className="shell__heading">{nav.title}</span>}
          {nav.items.filter((item) => canAccessItem(user, item) && (!supplierLocked || ['/supplier/verification', '/account'].includes(item.to))).map((item) => {
            const Icon = item.icon;
            if (!item.to) {
              return (
                <span key={item.label} className="shell__link is-disabled" aria-disabled="true">
                  <Icon size={18} aria-hidden /> {item.label}
                  <span className="badge badge--soon shell__link-soon">Soon</span>
                </span>
              );
            }
            return (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `shell__link${isActive ? ' is-active' : ''}`}>
                <Icon size={18} aria-hidden /> {item.label}
              </NavLink>
            );
          })}
        </nav>
        <div className="shell__user">
          <div>
            <div className="shell__user-name">{user.fullName}</div>
            <div className="muted small">{ROLE_TEXT[role] || ''}</div>
          </div>
                    <NavLink to="/account" className={({ isActive }) => `shell__link${isActive ? ' is-active' : ''}`}>
            <UserCog size={18} aria-hidden /> Account
          </NavLink>
          <button className="btn btn--quiet btn--small" onClick={() => { signOut(); navigate('/'); }}>
            <LogOut size={16} aria-hidden /> Sign out
          </button>
        </div>
      </aside>
      <div className="shell__main">
        {!adminPanel && <div className="shell__bar">
          {panelBack && isMobile ? (
            <div className="hb-mobile-title-with-back">
              <PanelBackLink to={panelBack.to} label={panelBack.label} />
              <strong>{panelTitle}</strong>
            </div>
          ) : panelTitle ? <strong>{panelTitle}</strong> : <Brand to={homeFor(user)} />}
          <div className="shell__bar-actions">
            <NotificationBell homePath={homeFor(user)} />
            <button ref={menuToggleRef} type="button" className="icon-button" onClick={() => setOpen((o) => !o)} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="app-sidebar">
              {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
            </button>
          </div>
        </div>}
        <header className="topline">
          {adminPanel && <div className="overview-toolbar-title">
            {panelBack && <PanelBackLink to={panelBack.to} label={panelBack.label} />}
            {isMobile && <button ref={menuToggleRef} className="icon-button" type="button"
              aria-label="Open navigation" aria-expanded={open} aria-controls="app-sidebar"
              onClick={() => setOpen(true)}><Menu size={18} aria-hidden /></button>}
            <h1>{adminTitle}</h1>
            <span className="overview-chip">{ROLE_TEXT[role]}</span>
          </div>}
          {panelTitle && <div className="overview-toolbar-title">{panelBack && !isMobile && <PanelBackLink to={panelBack.to} label={panelBack.label} />}<strong>{panelTitle}</strong><span className="overview-chip">{ROLE_TEXT[role]}</span></div>}
          <NotificationBell homePath={homeFor(user)} />
          {supplierPanel && pathname.replace(/\/$/, '') === '/supplier' && <div id="supplier-overview-search" />}
          {supplierCanAdd && pathname.replace(/\/$/, '') === '/supplier' && <Link className="btn btn--small" to="/supplier/products/new">Add Product</Link>}
          {hospitalAction && <Link className="btn btn--small" to={hospitalAction[0]}>{hospitalAction[1]}</Link>}
          {hospitalOverview && <div id="hospital-cart-action" />}
          {adminPanel && adminPath === '/admin' && adminQueuePath && <Link className="btn btn--small" to={adminQueuePath}>Review Queues</Link>}
          {visibleAdminLink && !isAdminOrderDetail && adminLink[0] !== '/admin' && <Link className={`btn btn--small${adminPath === '/admin/orders' ? '' : ' btn--quiet'}`} to={adminLink[0]}>{adminLink[1]}</Link>}
        </header>
        <div className="shell__content" id="main-content" tabIndex={-1}>
          <VerifyEmailBanner />
          <main><ErrorBoundary embedded>
            {supplierLocked && supplierPanel && !allowSupplierPath && pathname.replace(/\/$/, '') !== '/supplier' ? (
              !supplierProfile.data && !supplierProfile.failure ? <Loading /> : <Navigate to="/supplier/verification" replace />
            ) : <Outlet />}
          </ErrorBoundary></main>
        </div>
      </div>
    </div>
  );
}

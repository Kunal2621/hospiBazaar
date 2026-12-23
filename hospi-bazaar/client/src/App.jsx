import { SupplierWallet, AdminWallet } from './pages/shared/Wallet.jsx';
import { safePath } from './pages/errors/SessionExpired.jsx';
import { homeFor } from './auth.jsx';
import { Route, Routes, useLocation, createRoutesFromChildren, matchRoutes } from 'react-router-dom';
import NotFound from './pages/errors/NotFound.jsx';
import { canAccessItem, PublicLayout, RequireRole, RequireType, RequireUser } from './components/layouts.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import { ForgotPassword, ResetPassword } from './pages/PasswordReset.jsx';
import VerifyEmail from './pages/VerifyEmail.jsx';
import RegisterHospital from './pages/RegisterHospital.jsx';
import RegisterSupplier from './pages/RegisterSupplier.jsx';
import Registration from './pages/Registration.jsx';
import Marketplace from './pages/Marketplace.jsx';
import ProductPage from './pages/ProductPage.jsx';
import { TransportDetail, TransportInbox, TransportNew } from './pages/shared/Transport.jsx';
import CompareProducts from './pages/hospital/CompareProducts.jsx';
import HospitalDashboard from './pages/HospitalDashboard.jsx';
import SupplierDashboard, { SupplierVerification } from './pages/SupplierDashboard.jsx';
import AdminQueue from './pages/AdminDashboard.jsx';
import Cart from './pages/hospital/Cart.jsx';
import Favorites from './pages/hospital/Favorites.jsx';
import { RfqDetail, RfqList, RfqNew } from './pages/hospital/Rfqs.jsx';
import { ProductForm, ProductList } from './pages/supplier/Products.jsx';
import { SupplierRfqDetail, SupplierRfqList } from './pages/supplier/Rfqs.jsx';
import { OrderDetail, OrdersList } from './pages/shared/Orders.jsx';
import { NegotiationDetail, NegotiationsList } from './pages/shared/Negotiations.jsx';
import { ServiceDetail, ServiceList, ServiceNew, WarrantyList } from './pages/shared/Service.jsx';
import Account from './pages/Account.jsx';
import Reports from './pages/shared/Reports.jsx';
import Team from './pages/hospital/Team.jsx';
import Users from './pages/admin/Users.jsx';
import Analytics from './pages/admin/Analytics.jsx';
import SupplierPerformance from './pages/admin/SupplierPerformance.jsx';
import AuditLogs from './pages/admin/AuditLogs.jsx';
import Categories from './pages/admin/Categories.jsx';
import { AdminHome, Disputes, ManualOrders, Payouts, PlatformSettings, ProductApproval } from './pages/admin/Admin.jsx';

// Match the actual route definitions and reuse their access checks after authentication.
function destination(user, path) {
  if (!safePath(path)) return homeFor(user);
  const matches = matchRoutes(createRoutesFromChildren(routeTree().props.children), path);
  if (!matches || matches.some(({ route }) => {
    const element = route.element;
    if (route.path === '*') return true;
    if (element.type === RequireType) return user.type !== element.props.type;
    return element.type === RequireRole && !canAccessItem(user, element.props);
  })) return homeFor(user);
  return path;
}

export default function App() {
  const { pathname } = useLocation();
  return routeTree(pathname);
}

// Never reuse a detail form or an open dialog for a different record.
function routeTree(pathname) {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/login" element={<Login destination={destination} />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/register" element={<Registration />} />
        <Route path="/" element={<Landing />} />
        <Route path="/marketplace" element={<Marketplace />} />
        <Route path="/products/:slug" element={<ProductPage key={pathname} />} />
        <Route path="/register/hospital" element={<RegisterHospital />} />
        <Route path="/register/supplier" element={<RegisterSupplier />} />
      </Route>

            <Route element={<RequireUser />}>
        <Route path="/account" element={<Account />} />
      </Route>

      <Route element={<RequireType type="hospital_user" />}>
        <Route path="/hospital" element={<HospitalDashboard />} />
        <Route path="/hospital/favorites" element={<Favorites />} />
        <Route path="/hospital/compare" element={<CompareProducts />} />
        <Route path="/hospital/transport" element={<TransportInbox base="/hospital" />} />
        <Route path="/hospital/transport/new" element={<TransportNew />} />
        <Route path="/hospital/transport/:id" element={<TransportDetail key={pathname} base="/hospital" />} />
        <Route path="/hospital/cart" element={<RequireRole hospitalRoles={['hospital_admin', 'purchase_manager', 'purchase_executive']}><Cart /></RequireRole>} />
        <Route path="/hospital/rfqs" element={<RfqList />} />
        <Route path="/hospital/rfqs/new" element={<RequireRole hospitalRoles={['hospital_admin', 'purchase_manager', 'purchase_executive']}><RfqNew /></RequireRole>} />
        <Route path="/hospital/rfqs/:id" element={<RfqDetail key={pathname} />} />
        <Route path="/hospital/negotiations" element={<RequireRole hospitalRoles={['hospital_admin', 'purchase_manager', 'purchase_executive']}><NegotiationsList base="/hospital" party="hospital" /></RequireRole>} />
        <Route path="/hospital/negotiations/:id" element={<RequireRole hospitalRoles={['hospital_admin', 'purchase_manager', 'purchase_executive']}><NegotiationDetail key={pathname} base="/hospital" /></RequireRole>} />
        <Route path="/hospital/reports" element={<RequireRole hospitalRoles={['hospital_admin', 'purchase_manager']}><Reports /></RequireRole>} />
        <Route path="/hospital/team" element={<RequireRole hospitalRoles={['hospital_admin']}><Team /></RequireRole>} />
        <Route path="/hospital/orders" element={<OrdersList base="/hospital" party="hospital" />} />
        <Route path="/hospital/orders/:id" element={<OrderDetail key={pathname} base="/hospital" />} />
        <Route path="/hospital/warranty" element={<WarrantyList base="/hospital" party="hospital" />} />
        <Route path="/hospital/service" element={<ServiceList base="/hospital" party="hospital" />} />
        <Route path="/hospital/service/new" element={<ServiceNew base="/hospital" />} />
        <Route path="/hospital/service/:id" element={<ServiceDetail key={pathname} base="/hospital" party="hospital" />} />
      </Route>

      <Route element={<RequireType type="supplier_user" />}>
        <Route path="/supplier" element={<SupplierDashboard />} />
        <Route path="/supplier/verification" element={<SupplierVerification />} />
        <Route path="/supplier/wallet" element={<SupplierWallet />} />
        <Route path="/supplier/products" element={<ProductList />} />
        <Route path="/supplier/products/new" element={<ProductForm key={pathname} />} />
        <Route path="/supplier/products/:id" element={<ProductForm key={pathname} />} />
        <Route path="/supplier/rfqs" element={<SupplierRfqList />} />
        <Route path="/supplier/rfqs/:id" element={<SupplierRfqDetail key={pathname} />} />
        <Route path="/supplier/negotiations" element={<NegotiationsList base="/supplier" party="supplier" />} />
        <Route path="/supplier/transport" element={<TransportInbox base="/supplier" />} />
        <Route path="/supplier/transport/:id" element={<TransportDetail key={pathname} base="/supplier" />} />
        <Route path="/supplier/negotiations/:id" element={<NegotiationDetail key={pathname} base="/supplier" />} />
        <Route path="/supplier/reports" element={<RequireRole supplierRoles={['owner', 'operations']}><Reports /></RequireRole>} />
        <Route path="/supplier/orders" element={<OrdersList base="/supplier" party="supplier" />} />
        <Route path="/supplier/orders/:id" element={<OrderDetail key={pathname} base="/supplier" />} />
        <Route path="/supplier/warranty" element={<WarrantyList base="/supplier" party="supplier" />} />
        <Route path="/supplier/service" element={<ServiceList base="/supplier" party="supplier" />} />
        <Route path="/supplier/service/:id" element={<ServiceDetail key={pathname} base="/supplier" party="supplier" />} />
      </Route>

      <Route element={<RequireType type="admin" />}>
        <Route path="/admin/service" element={<RequireRole adminRoles={['super_admin', 'support']}><ServiceList base="/admin" party="admin" /></RequireRole>} />
        <Route path="/admin/service/:id" element={<RequireRole adminRoles={['super_admin', 'support']}><ServiceDetail key={pathname} base="/admin" party="admin" /></RequireRole>} />
        <Route path="/admin" element={<AdminHome />} />
        <Route path="/admin/products" element={<RequireRole adminRoles={['super_admin', 'catalog_manager']}><ProductApproval /></RequireRole>} />
        <Route path="/admin/categories" element={<RequireRole adminRoles={['super_admin', 'catalog_manager']}><Categories /></RequireRole>} />
        <Route path="/admin/orders" element={<OrdersList base="/admin" party="admin" />} />
        <Route path="/admin/orders/:id" element={<OrderDetail key={pathname} base="/admin" />} />
        <Route path="/admin/analytics" element={<RequireRole adminRoles={['super_admin', 'support']}><Analytics /></RequireRole>} />
        <Route path="/admin/supplier-performance" element={<RequireRole adminRoles={['super_admin', 'support']}><SupplierPerformance /></RequireRole>} />
        <Route path="/admin/reports" element={<RequireRole adminRoles={['super_admin', 'support']}><Reports /></RequireRole>} />
        <Route path="/admin/manual" element={<RequireRole adminRoles={['super_admin', 'support']}><ManualOrders /></RequireRole>} />
        <Route path="/admin/wallet" element={<RequireRole adminRoles={['super_admin', 'support']}><AdminWallet /></RequireRole>} />
        <Route path="/admin/payouts" element={<RequireRole adminRoles={['super_admin', 'support']}><Payouts /></RequireRole>} />
        <Route path="/admin/disputes" element={<RequireRole adminRoles={['super_admin', 'support']}><Disputes /></RequireRole>} />
        <Route path="/admin/users" element={<RequireRole adminRoles={['super_admin']}><Users /></RequireRole>} />
        <Route path="/admin/audit-logs" element={<RequireRole adminRoles={['super_admin']}><AuditLogs /></RequireRole>} />
        <Route path="/admin/settings" element={<RequireRole adminRoles={['super_admin']}><PlatformSettings /></RequireRole>} />
        {['suppliers', 'hospitals'].map(kind => (
          <Route key={kind} path={`/admin/${kind}`} element={<RequireRole adminRoles={['super_admin', 'verifier', 'support']}><AdminQueue kind={kind} /></RequireRole>} />
        ))}
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

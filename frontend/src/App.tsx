import { lazy, Suspense, useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { PublicLayout } from "./components/layout/PublicLayout";
import { AppLayout } from "./components/layout/AppLayout";
import { ProtectedRoute } from "./components/layout/ProtectedRoute";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Spinner } from "./components/ui/core";
import { retryChunk } from "./utils/lazyRetry";
import type { Role } from "./services/api";

// Route-level code splitting: each page is its own chunk, loaded on demand.
// The layouts stay eager (every route needs one). Pages use named exports,
// so each lazy import maps the named export to the default React.lazy expects.
// About.tsx and AdminData.tsx each export two pages; importing the same
// module twice still produces a single shared chunk.
// v7.24: every chunk import goes through retryChunk — a cold load over a
// slow tunnel can fail the chunk fetch once, and without a retry React
// throws and the error boundary shows "কিছু ভুল হয়েছে" until a manual
// reload (seen live on the homepage, 6 Dec). One retry recovers it.
const LandingPage = lazy(() => retryChunk(() => import("./pages/Landing")).then((m) => ({ default: m.LandingPage })));
const AboutPage = lazy(() => retryChunk(() => import("./pages/About")).then((m) => ({ default: m.AboutPage })));
const HowItWorksPage = lazy(() => retryChunk(() => import("./pages/About")).then((m) => ({ default: m.HowItWorksPage })));
const MarketplacePage = lazy(() => retryChunk(() => import("./pages/Marketplace")).then((m) => ({ default: m.MarketplacePage })));
const ProductDetailPage = lazy(() =>
  retryChunk(() => import("./pages/ProductDetail")).then((m) => ({ default: m.ProductDetailPage }))
);
const LoginPage = lazy(() => retryChunk(() => import("./pages/Login")).then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => retryChunk(() => import("./pages/Register")).then((m) => ({ default: m.RegisterPage })));
const ForgotPasswordPage = lazy(() =>
  retryChunk(() => import("./pages/ForgotPassword")).then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = lazy(() =>
  retryChunk(() => import("./pages/ResetPassword")).then((m) => ({ default: m.ResetPasswordPage }))
);
const VerifyEmailPage = lazy(() =>
  retryChunk(() => import("./pages/VerifyEmail")).then((m) => ({ default: m.VerifyEmailPage }))
);
const ContactPage = lazy(() => retryChunk(() => import("./pages/InfoPages")).then((m) => ({ default: m.ContactPage })));
const FaqPage = lazy(() => retryChunk(() => import("./pages/InfoPages")).then((m) => ({ default: m.FaqPage })));
const PrivacyPage = lazy(() => retryChunk(() => import("./pages/InfoPages")).then((m) => ({ default: m.PrivacyPage })));
const TermsPage = lazy(() => retryChunk(() => import("./pages/InfoPages")).then((m) => ({ default: m.TermsPage })));
const RefundPage = lazy(() => retryChunk(() => import("./pages/InfoPages")).then((m) => ({ default: m.RefundPage })));
const DashboardPage = lazy(() => retryChunk(() => import("./pages/Dashboard")).then((m) => ({ default: m.DashboardPage })));
const FarmsPage = lazy(() => retryChunk(() => import("./pages/Farms")).then((m) => ({ default: m.FarmsPage })));
const ListingNewPage = lazy(() => retryChunk(() => import("./pages/ListingNew")).then((m) => ({ default: m.ListingNewPage })));
const MyListingsPage = lazy(() => retryChunk(() => import("./pages/MyListings")).then((m) => ({ default: m.MyListingsPage })));
const PricesPage = lazy(() => retryChunk(() => import("./pages/Prices")).then((m) => ({ default: m.PricesPage })));
const WeatherPage = lazy(() => retryChunk(() => import("./pages/Weather")).then((m) => ({ default: m.WeatherPage })));
const MatchesPage = lazy(() => retryChunk(() => import("./pages/Matches")).then((m) => ({ default: m.MatchesPage })));
const OffersPage = lazy(() => retryChunk(() => import("./pages/Offers")).then((m) => ({ default: m.OffersPage })));
const MessagesPage = lazy(() => retryChunk(() => import("./pages/Messages")).then((m) => ({ default: m.MessagesPage })));
const OrdersPage = lazy(() => retryChunk(() => import("./pages/Orders")).then((m) => ({ default: m.OrdersPage })));
const OrderDetailPage = lazy(() => retryChunk(() => import("./pages/OrderDetail")).then((m) => ({ default: m.OrderDetailPage })));
const AssistantPage = lazy(() => retryChunk(() => import("./pages/Assistant")).then((m) => ({ default: m.AssistantPage })));
const DeliveriesPage = lazy(() => retryChunk(() => import("./pages/Deliveries")).then((m) => ({ default: m.DeliveriesPage })));
const VehiclesPage = lazy(() => retryChunk(() => import("./pages/Vehicles")).then((m) => ({ default: m.VehiclesPage })));
const AdminDashboardPage = lazy(() =>
  retryChunk(() => import("./pages/AdminDashboard")).then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminUsersPage = lazy(() => retryChunk(() => import("./pages/AdminUsers")).then((m) => ({ default: m.AdminUsersPage })));
const AdminDataSourcesPage = lazy(() =>
  retryChunk(() => import("./pages/AdminData")).then((m) => ({ default: m.AdminDataSourcesPage }))
);
const AdminAuditLogsPage = lazy(() =>
  retryChunk(() => import("./pages/AdminData")).then((m) => ({ default: m.AdminAuditLogsPage }))
);
const AdminPartnersPage = lazy(() =>
  retryChunk(() => import("./pages/AdminPartners")).then((m) => ({ default: m.AdminPartnersPage }))
);
const AdminCategoriesPage = lazy(() =>
  retryChunk(() => import("./pages/AdminCategories")).then((m) => ({ default: m.AdminCategoriesPage }))
);
const AdminApprovalsPage = lazy(() =>
  retryChunk(() => import("./pages/AdminApprovals")).then((m) => ({ default: m.AdminApprovalsPage }))
);
const NotificationsPage = lazy(() =>
  retryChunk(() => import("./pages/Notifications")).then((m) => ({ default: m.NotificationsPage }))
);
const ProfilePage = lazy(() => retryChunk(() => import("./pages/Profile")).then((m) => ({ default: m.ProfilePage })));
const TrackOrderPage = lazy(() => retryChunk(() => import("./pages/TrackOrder")).then((m) => ({ default: m.TrackOrderPage })));
const NotFoundPage = lazy(() => retryChunk(() => import("./pages/NotFound")).then((m) => ({ default: m.NotFoundPage })));

/** Scroll restoration: every navigation starts at the top. Without this,
 *  following a link from a scrolled page (e.g. the hero CTA) landed
 *  mid-page and felt like the button had only scrolled (fix 4). */
function ScrollToTop() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname, search]);
  return null;
}

function P({ children, roles }: { children: React.ReactNode; roles?: Role[] }) {
  return <ProtectedRoute roles={roles}>{children}</ProtectedRoute>;
}

function PageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Spinner />
    </div>
  );
}

export default function App() {
  const location = useLocation();
  return (
    // ErrorBoundary sits outside Suspense so it also catches failed lazy
    // chunk loads; resetKey recovers the app when the user navigates away
    // from a crashed page.
    <ErrorBoundary resetKey={location.pathname}>
      <ScrollToTop />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Public layout — no sidebar. Shopping pages (landing,
              marketplace, product detail) and public info pages all live
              here, so a logged-in shopper never jumps into the app sidebar
              layout mid-shop: the header, dark nav and centred container
              stay exactly where they were on the landing page. */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/marketplace" element={<MarketplacePage />} />
            <Route path="/marketplace/:id" element={<ProductDetailPage />} />
            <Route path="/track" element={<TrackOrderPage />} />
            <Route path="/prices" element={<PricesPage />} />
            <Route path="/weather" element={<WeatherPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/how-it-works" element={<HowItWorksPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/faq" element={<FaqPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/refund" element={<RefundPage />} />
          </Route>

          {/* App layout — top nav + mobile bottom nav (no sidebar since
              v7). Dashboard/app pages only; shopping and public info
              pages moved to PublicLayout above. */}
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<P><DashboardPage /></P>} />
            <Route path="/farms" element={<P roles={["farmer"]}><FarmsPage /></P>} />
            <Route path="/listings/new" element={<P roles={["farmer"]}><ListingNewPage /></P>} />
            <Route path="/listings/mine" element={<P roles={["farmer"]}><MyListingsPage /></P>} />
            <Route path="/matches" element={<P><MatchesPage /></P>} />
            <Route path="/offers" element={<P roles={["farmer", "buyer"]}><OffersPage /></P>} />
            <Route path="/messages" element={<P roles={["farmer", "buyer", "transporter"]}><MessagesPage /></P>} />
            <Route path="/messages/:id" element={<P roles={["farmer", "buyer", "transporter"]}><MessagesPage /></P>} />
            <Route path="/orders" element={<P><OrdersPage /></P>} />
            <Route path="/orders/:id" element={<P><OrderDetailPage /></P>} />
            <Route path="/assistant" element={<P><AssistantPage /></P>} />
            <Route path="/deliveries" element={<P roles={["transporter"]}><DeliveriesPage /></P>} />
            <Route path="/vehicles" element={<P roles={["transporter"]}><VehiclesPage /></P>} />
            <Route path="/admin" element={<P roles={["admin"]}><AdminDashboardPage /></P>} />
            <Route path="/admin/users" element={<P roles={["admin"]}><AdminUsersPage /></P>} />
            <Route path="/admin/data-sources" element={<P roles={["admin"]}><AdminDataSourcesPage /></P>} />
            <Route path="/admin/audit-logs" element={<P roles={["admin"]}><AdminAuditLogsPage /></P>} />
            <Route path="/admin/delivery-partners" element={<P roles={["admin"]}><AdminPartnersPage /></P>} />
            <Route path="/admin/categories" element={<P roles={["admin"]}><AdminCategoriesPage /></P>} />
            <Route path="/admin/approvals" element={<P roles={["admin"]}><AdminApprovalsPage /></P>} />
            <Route path="/notifications" element={<P><NotificationsPage /></P>} />
            <Route path="/profile" element={<P><ProfilePage /></P>} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

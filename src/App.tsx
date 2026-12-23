import React, { useState, useEffect } from 'react';
import { CartProvider, useCart } from './context/CartContext';
import { StoreProvider, useStore } from './context/StoreContext';
import { AdminAuthProvider, useAdminAuth } from './context/AdminAuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { Header } from './components/layout/Header';
import { SaleProvider, useSale } from './context/SaleContext';
import { SaleStrip } from './components/layout/SaleStrip';
import { Footer } from './components/layout/Footer';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { SocialBar } from './components/layout/SocialBar';
import { WhatsAppFloatingButton } from './components/layout/WhatsAppFloatingButton';
import { HomePage } from './pages/HomePage';
import { useTiltSurfaces } from './hooks/useTilt3D';
import { useScrollReveal } from './motion/reveal';
import { useScrollDepth } from './motion/depth';
import { initSourceTracker } from './utils/sourceTracker';
import { getSeoCategory } from './data/seoCategories';
import { getSeoGuide } from './data/seoGuides';
import { getSeoGuideEn } from './data/seoGuidesEn';
import type { AdminTab } from './pages/admin/AdminLayout';

const CartDrawer = React.lazy(() => import('./components/cart/CartDrawer').then(m => ({ default: m.CartDrawer })));
const ProductsPage = React.lazy(() => import('./pages/ProductsPage').then(m => ({ default: m.ProductsPage })));
const ProductDetailPage = React.lazy(() => import('./pages/ProductDetailPage').then(m => ({ default: m.ProductDetailPage })));
const CartPage = React.lazy(() => import('./pages/CartPage').then(m => ({ default: m.CartPage })));

const CheckoutPage = React.lazy(() => import('./pages/CheckoutPage').then(m => ({ default: m.CheckoutPage })));
const OrderSuccessPage = React.lazy(() => import('./pages/OrderSuccessPage').then(m => ({ default: m.OrderSuccessPage })));
const AboutPage = React.lazy(() => import('./pages/AboutPage').then(m => ({ default: m.AboutPage })));
const ContactPage = React.lazy(() => import('./pages/ContactPage').then(m => ({ default: m.ContactPage })));
const PolicyPage = React.lazy(() => import('./pages/PolicyPage').then(m => ({ default: m.PolicyPage })));
const OrderTrackingPage = React.lazy(() => import('./pages/OrderTrackingPage').then(m => ({ default: m.OrderTrackingPage })));
const AccountPage = React.lazy(() => import('./pages/account/AccountPage'));
const AccountAuthPage = React.lazy(() => import('./pages/account/AccountAuthPage'));
const NotFoundPage = React.lazy(() => import('./pages/NotFoundPage').then(m => ({ default: m.NotFoundPage })));
const CategoryPage = React.lazy(() => import('./pages/CategoryPage').then(m => ({ default: m.CategoryPage })));
const GuidesPage = React.lazy(() => import('./pages/GuidesPage').then(m => ({ default: m.GuidesPage })));
const GuidePage = React.lazy(() => import('./pages/GuidePage').then(m => ({ default: m.GuidePage })));
const SizeCalculatorPage = React.lazy(() => import('./pages/SizeCalculatorPage').then(m => ({ default: m.SizeCalculatorPage })));

const AdminLayout = React.lazy(() => import('./pages/admin/AdminLayout').then(m => ({ default: m.AdminLayout })));
const AdminLoginPage = React.lazy(() => import('./pages/admin/AdminLoginPage').then(m => ({ default: m.AdminLoginPage })));
const AdminDashboardPage = React.lazy(() => import('./pages/admin/AdminDashboardPage').then(m => ({ default: m.AdminDashboardPage })));
const AdminProductsPage = React.lazy(() => import('./pages/admin/AdminProductsPage').then(m => ({ default: m.AdminProductsPage })));
const AdminProductEditPage = React.lazy(() => import('./pages/admin/AdminProductEditPage').then(m => ({ default: m.AdminProductEditPage })));
const AdminCategoriesPage = React.lazy(() => import('./pages/admin/AdminCategoriesPage').then(m => ({ default: m.AdminCategoriesPage })));
const AdminOrdersPage = React.lazy(() => import('./pages/admin/AdminOrdersPage').then(m => ({ default: m.AdminOrdersPage })));
const AdminOrderDetailPage = React.lazy(() => import('./pages/admin/AdminOrderDetailPage').then(m => ({ default: m.AdminOrderDetailPage })));
const AdminCouponsPage = React.lazy(() => import('./pages/admin/AdminCouponsPage').then(m => ({ default: m.AdminCouponsPage })));
const AdminContentPage = React.lazy(() => import('./pages/admin/AdminContentPage').then(m => ({ default: m.AdminContentPage })));
const AdminContactPage = React.lazy(() => import('./pages/admin/AdminContactPage').then(m => ({ default: m.AdminContactPage })));
const AdminHeroSliderPage = React.lazy(() => import('./pages/admin/AdminHeroSliderPage').then(m => ({ default: m.AdminHeroSliderPage })));
const AdminSettingsPage = React.lazy(() => import('./pages/admin/AdminSettingsPage').then(m => ({ default: m.AdminSettingsPage })));
const AdminUsersPage = React.lazy(() => import('./pages/admin/AdminUsersPage').then(m => ({ default: m.AdminUsersPage })));

function AdminLoadingSpinner() {
  return (
    <div className="min-h-screen bg-[#09090b] flex items-center justify-center text-xs text-neutral-400">
      <div className="flex flex-col items-center gap-3">
        <div className="w-6 h-6 border-2 border-[#d8ae73]/30 border-t-[#d8ae73] rounded-full animate-spin" />
        <span>جاري تحميل الصفحة...</span>
      </div>
    </div>
  );
}

function StorefrontScrollProgress() {
  return <div className="oz-scroll-progress" aria-hidden="true" />;
}
function AppContent() {
  const { isAuthenticated, isLoading: authLoading } = useAdminAuth();
  const { content } = useStore();
  const { live: saleLive, sale: liveSale } = useSale();
  const { itemCount, isCartOpen, setIsCartOpen } = useCart();
  const [cartDrawn, setCartDrawn] = useState(false);
  useEffect(() => { if (isCartOpen) setCartDrawn(true); }, [isCartOpen]);
  const { isDark } = useTheme();
  const { language } = useLanguage();

  // Site-wide depth layer: 3D tilt on marked surfaces and scroll reveal on
  // marked blocks. Both no-op under prefers-reduced-motion.
  useTiltSurfaces();
  useScrollReveal();
  // Depth: the layers marked data-oz-depth drift against the scroll, transform
  // only, one shared frame, nothing on screen at rest under reduced motion.
  useScrollDepth();

  // currentPath always includes the query string (e.g. /products?category=polo),
  // both after in-app navigation AND after a browser refresh / back button.
  const readLocation = () =>
    (window.location.pathname || '/') + (window.location.search || '');

  const [currentPath, setCurrentPath] = useState<string>(readLocation);

  // Sync browser history
  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(readLocation());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Initialize marketing order source tracker on visitor entry
  useEffect(() => {
    initSourceTracker();
  }, []);

  const navigate = (path: string) => {
    // Reset native scroll before React swaps the keyed route root, so the new page never inherits the old page's position.
    window.scrollTo(0, 0);
    window.history.pushState({}, '', path);
    setCurrentPath(path);
  };

  const pathname = currentPath.split('?')[0].replace(/(.)\/+$/, '$1') || '/';
  const search = currentPath.includes('?') ? currentPath.slice(currentPath.indexOf('?')) : '';

  // Routes the app resolves. Anything else renders NotFoundPage, and the server
  // answers the same URL with a real 404 instead of the SPA shell.
  const isKnownRoute =
    pathname === '/' ||
    pathname === '/products' ||
    pathname.startsWith('/products/') ||
    pathname.startsWith('/category/') ||
    pathname === '/guides' ||
    pathname.startsWith('/guides/') ||
    pathname === '/size-calculator' ||
    pathname === '/cart' ||
    pathname === '/checkout' ||
    pathname.startsWith('/order-success/') ||
    pathname === '/about' ||
    pathname === '/contact' ||
    pathname === '/policies/returns' ||
    pathname === '/policies/shipping' ||
    pathname === '/policies/exchange' ||
    pathname === '/track' ||
    pathname === '/account' ||
    pathname === '/account/login' ||
    pathname === '/account/register' ||
    pathname === '/account/forgot' ||
    pathname === '/account/reset' ||
    pathname.startsWith('/admin');

  // Keep SEO metadata aligned with the active public route and language.
  useEffect(() => {
    const isAr = language === 'ar';
    const privateRoute =
      pathname === '/cart' ||
      pathname === '/checkout' ||
      pathname.startsWith('/order-success/') ||
      pathname === '/track' ||
      pathname.startsWith('/admin');

    if (!isKnownRoute) {
      document.title = isAr ? 'الصفحة غير موجودة | Outfit Zone' : 'Page not found | Outfit Zone';
    } else if (pathname === '/') {
      document.title = isAr
        ? 'Outfit Zone | ملابس رجالي وستريت وير في مصر - Wear In The Zone'
        : 'Outfit Zone | Men’s Streetwear in Egypt - Wear In The Zone';
    } else if (pathname.startsWith('/category/')) {
      const categoryCopy = getSeoCategory(pathname.slice('/category/'.length));
      document.title = categoryCopy ? categoryCopy.title : (isAr ? 'القسم غير موجود | Outfit Zone' : 'Category not found | Outfit Zone');
    } else if (pathname === '/guides') {
      document.title = isAr ? 'أدلة الشراء | Outfit Zone' : 'Buying guides | Outfit Zone';
    } else if (pathname.startsWith('/guides/')) {
      const guideCopy = isAr
        ? getSeoGuide(pathname.slice('/guides/'.length))
        : getSeoGuideEn(pathname.slice('/guides/'.length)) || getSeoGuide(pathname.slice('/guides/'.length));
      document.title = guideCopy ? guideCopy.title : (isAr ? 'الدليل غير موجود | Outfit Zone' : 'Guide not found | Outfit Zone');
    } else if (pathname === '/size-calculator') {
      document.title = isAr ? 'حاسبة المقاسات | Outfit Zone' : 'Size calculator | Outfit Zone';
    } else if (pathname.startsWith('/products/')) {
      document.title = isAr ? 'تفاصيل الموديل | Outfit Zone' : 'Product Details | Outfit Zone';
    } else if (pathname.startsWith('/products')) {
      document.title = isAr ? 'ملابس رجالي وستريت وير | تشكيلة Outfit Zone' : 'Men’s Streetwear Collection | Outfit Zone';
    } else if (pathname === '/cart') {
      document.title = isAr ? 'سلة المشتريات | Outfit Zone' : 'Shopping Bag | Outfit Zone';
    } else if (pathname === '/checkout') {
      document.title = isAr
        ? 'إتمام الطلب (الدفع عند الاستلام) | Outfit Zone'
        : 'Checkout (Cash on Delivery) | Outfit Zone';
    } else if (pathname.startsWith('/order-success/')) {
      document.title = isAr ? 'تم استلام طلبك بنجاح | Outfit Zone' : 'Order Received | Outfit Zone';
    } else if (pathname === '/about') {
      document.title = isAr ? 'قصتنا وعن البراند | Outfit Zone' : 'About the Brand | Outfit Zone';
    } else if (pathname === '/contact') {
      document.title = isAr ? 'تواصل معنا | Outfit Zone' : 'Contact Us | Outfit Zone';
    } else if (pathname.startsWith('/policies')) {
      document.title =
        pathname === '/policies/shipping'
          ? isAr
            ? 'الشحن والتوصيل | Outfit Zone'
            : 'Shipping & Delivery | Outfit Zone'
          : pathname === '/policies/exchange'
          ? isAr
            ? 'استبدال المقاس | Outfit Zone'
            : 'Size Exchange | Outfit Zone'
          : isAr
          ? 'سياسة الاسترجاع | Outfit Zone'
          : 'Returns Policy | Outfit Zone';
    } else if (pathname === '/track') {
      document.title = isAr ? 'تتبع حالة طلبك | Outfit Zone' : 'Track Your Order | Outfit Zone';
    } else if (pathname.startsWith('/admin')) {
      document.title = 'لوحة التحكم | Outfit Zone Admin';
    }

    const setMeta = (selector: string, attribute: 'name' | 'property', key: string, value: string) => {
      let element = document.head.querySelector<HTMLMetaElement>(selector);
      if (!element) {
        element = document.createElement('meta');
        element.setAttribute(attribute, key);
        document.head.appendChild(element);
      }
      element.content = value;
    };

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (privateRoute || !isKnownRoute) {
      canonical?.remove();
      setMeta('meta[name="robots"]', 'name', 'robots', 'noindex, nofollow');
    } else {
      document.head.querySelector('meta[name="robots"]')?.remove();
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.rel = 'canonical';
        document.head.appendChild(canonical);
      }
      canonical.href = `https://outfitzone-eg.vercel.app${pathname === '/products' ? '/products' : pathname}`;
      setMeta('meta[property="og:url"]', 'property', 'og:url', canonical.href);

      // Both language versions of every public page are the same URL with a
      // language parameter, so each one is declared to search engines instead
      // of being read as duplicate content.
      const hreflang = (lang: string, href: string) => {
        const selector = `link[rel="alternate"][hreflang="${lang}"]`;
        let link = document.head.querySelector<HTMLLinkElement>(selector);
        if (!link) {
          link = document.createElement('link');
          link.rel = 'alternate';
          link.hreflang = lang;
          document.head.appendChild(link);
        }
        link.href = href;
      };
      const base = canonical.href.split('?')[0];
      hreflang('ar', `${base}?lang=ar`);
      hreflang('en', `${base}?lang=en`);
      hreflang('x-default', base);
    }

    const descriptions: Record<string, string> = isAr
      ? {
          '/': 'Outfit Zone متجر أحذية وسنيكرز وملابس رجالي في مصر. أحذية من مقاس 38، سنيكرز وملابس مختارة، الدفع عند الاستلام ومعاينة المنتج قبل الدفع.',
          '/products': 'تصفح أحذية وسنيكرز وملابس Outfit Zone الرجالي في مصر: موديلات مختارة بمقاسات حقيقية وصور للمنتج نفسه، مع الدفع عند الاستلام.',
          '/about': 'تعرف على Outfit Zone: متجر مصري للأحذية والسنيكرز والملابس الرجالي بمقاسات حقيقية وصور للمنتج نفسه.',
          '/contact': 'تواصل مع Outfit Zone للاستفسار عن المنتجات والمقاسات والطلبات.',
        }
      : {
          '/': 'Outfit Zone is an Egyptian store for shoes, sneakers and men’s clothing, with sizes from 38, cash on delivery and a look at the product before you pay.',
          '/products': 'Browse Outfit Zone men’s clothing and streetwear collection in Egypt, including available T-shirts, polos and shirts.',
          '/about': 'Learn about Outfit Zone and our approach to modern men’s streetwear.',
          '/contact': 'Contact Outfit Zone about products, sizing and orders.',
        };
    if (!privateRoute) {
      // The server renders a description that belongs to this page (category, guide,
      // size calculator, product). Only fill one in when the page has none, so the
      // generic line never replaces it in the rendered DOM.
      const mappedDescription = descriptions[pathname];
      const hasDescription = Boolean(document.head.querySelector('meta[name="description"]'));
      const description = mappedDescription || (isAr
        ? 'اكتشف هذا الموديل من Outfit Zone، براند الستريت وير الرجالي المصري.'
        : 'Discover this style from Outfit Zone, an Egyptian men’s streetwear brand.');
      if (mappedDescription || !hasDescription) {
        setMeta('meta[name="description"]', 'name', 'description', description);
        setMeta('meta[property="og:description"]', 'property', 'og:description', description);
      }
      setMeta('meta[property="og:title"]', 'property', 'og:title', document.title);
      setMeta('meta[property="og:type"]', 'property', 'og:type', pathname.startsWith('/products/') ? 'product' : 'website');
    }
  }, [pathname, language]);

  // Route Parsers
  // The slug is passed on exactly as it appears in the URL; the API layer decodes it,
  // so refreshing /products/<slug> resolves the same product as clicking a card.
  const productSlug = pathname.startsWith('/products/') ? pathname.slice('/products/'.length) : '';
  const isProductDetail = productSlug.length > 0;

  const orderNumber = pathname.startsWith('/order-success/')
    ? pathname.slice('/order-success/'.length)
    : '';
  const isOrderSuccess = orderNumber.length > 0;

  const isAdminRoute = pathname.startsWith('/admin');

  // ==============================================================================
  // ADMIN ROUTES (Lazy-loaded and strictly isolated from customer interface)
  // ==============================================================================
  if (isAdminRoute) {
    if (authLoading) {
      return <AdminLoadingSpinner />;
    }

    // Unauthenticated admin route handling: redirect to /admin/login
    if (!isAuthenticated) {
      return (
        <React.Suspense fallback={<AdminLoadingSpinner />}>
          <AdminLoginPage
            onBackToStore={() => navigate('/')}
            onLoginSuccess={() => navigate('/admin')}
          />
        </React.Suspense>
      );
    }

    // If authenticated user visits /admin/login, direct them to /admin dashboard directly
    if (pathname === '/admin/login') {
      window.history.replaceState({}, '', '/admin');
    }

    // Authenticated admin routing:
    let activeTab: AdminTab = 'dashboard';
    if (pathname.startsWith('/admin/products')) {
      activeTab = 'products';
    } else if (pathname.startsWith('/admin/categories')) {
      activeTab = 'categories';
    } else if (pathname.startsWith('/admin/orders')) {
      activeTab = 'orders';
    } else if (pathname.startsWith('/admin/coupons')) {
      activeTab = 'coupons';
    } else if (pathname.startsWith('/admin/content')) {
      activeTab = 'content';
    } else if (pathname.startsWith('/admin/contact')) {
      activeTab = 'contact';
    } else if (pathname.startsWith('/admin/hero-slider')) {
      activeTab = 'hero-slider';
    } else if (pathname.startsWith('/admin/settings')) {
      activeTab = 'settings';
    } else if (pathname.startsWith('/admin/users')) {
      activeTab = 'users';
    }

    // Parse edit product / view order IDs
    const isNewProduct = pathname === '/admin/products/new';
    const isEditProduct = pathname.startsWith('/admin/products/') && pathname.endsWith('/edit');
    const editProductId = isEditProduct
      ? pathname.replace('/admin/products/', '').replace('/edit', '')
      : null;

    const isOrderDetail =
      pathname.startsWith('/admin/orders/') && pathname !== '/admin/orders';
    const orderDetailId = isOrderDetail ? pathname.replace('/admin/orders/', '') : null;

    return (
      <React.Suspense fallback={<AdminLoadingSpinner />}>
      <AdminLayout
          currentTab={activeTab}
          onSelectTab={(tab) => {
            if (tab === 'dashboard') navigate('/admin');
            if (tab === 'products') navigate('/admin/products');
            if (tab === 'categories') navigate('/admin/categories');
            if (tab === 'orders') navigate('/admin/orders');
            if (tab === 'coupons') navigate('/admin/coupons');
            if (tab === 'content') navigate('/admin/content');
            if (tab === 'contact') navigate('/admin/contact');
            if (tab === 'hero-slider') navigate('/admin/hero-slider');
            if (tab === 'settings') navigate('/admin/settings');
            if (tab === 'users') navigate('/admin/users');
          }}
          onExitAdmin={() => navigate('/')}
        >
          {/* /admin Dashboard */}
          {activeTab === 'dashboard' && (
            <AdminDashboardPage
              onNavigateTab={(tab) => {
                if (tab === 'dashboard') navigate('/admin');
                if (tab === 'products') navigate('/admin/products');
                if (tab === 'categories') navigate('/admin/categories');
                if (tab === 'orders') navigate('/admin/orders');
                if (tab === 'coupons') navigate('/admin/coupons');
                if (tab === 'content') navigate('/admin/content');
                if (tab === 'contact') navigate('/admin/contact');
                if (tab === 'hero-slider') navigate('/admin/hero-slider');
                if (tab === 'settings') navigate('/admin/settings');
              }}
              onSelectOrder={(id) => navigate(`/admin/orders/${id}`)}
              onNewProduct={() => navigate('/admin/products/new')}
            />
          )}

          {/* /admin/products */}
          {activeTab === 'products' && (
            <>
              {isNewProduct ? (
                <AdminProductEditPage
                  productId={null}
                  onBack={() => navigate('/admin/products')}
                  onSaved={() => navigate('/admin/products')}
                />
              ) : isEditProduct && editProductId ? (
                <AdminProductEditPage
                  productId={editProductId}
                  onBack={() => navigate('/admin/products')}
                  onSaved={() => navigate('/admin/products')}
                />
              ) : (
                <AdminProductsPage
                  onNewProduct={() => navigate('/admin/products/new')}
                  onEditProduct={(id) => navigate(`/admin/products/${id}/edit`)}
                />
              )}
            </>
          )}

          {/* /admin/categories */}
          {activeTab === 'categories' && <AdminCategoriesPage />}

          {/* /admin/orders */}
          {activeTab === 'orders' && (
            <>
              {isOrderDetail && orderDetailId ? (
                <AdminOrderDetailPage
                  orderId={orderDetailId}
                  onBack={() => navigate('/admin/orders')}
                />
              ) : (
                <AdminOrdersPage
                  onSelectOrder={(id) => navigate(`/admin/orders/${id}`)}
                />
              )}
            </>
          )}

          {/* /admin/coupons */}
          {activeTab === 'coupons' && <AdminCouponsPage />}

          {/* /admin/content */}
          {activeTab === 'content' && <AdminContentPage />}


          {/* /admin/contact */}
          {activeTab === 'contact' && <AdminContactPage />}

          {/* /admin/hero-slider */}
          {activeTab === 'hero-slider' && <AdminHeroSliderPage />}

          {/* /admin/settings */}
          {activeTab === 'settings' && <AdminSettingsPage />}

          {/* /admin/users */}
          {activeTab === 'users' && <AdminUsersPage />}
        </AdminLayout>
      </React.Suspense>
    );
  }

  // ==============================================================================
  // CUSTOMER STOREFRONT ROUTES
  // ==============================================================================
  return (
    <div
      className={`min-h-screen flex flex-col font-sans transition-colors w-full max-w-full overflow-x-clip ${
        isDark
          ? 'bg-[#0a0a0d] text-[#f5f2eb]'
          : 'bg-[#f4f4f2] text-[#0d0d10]'
      }`}
    >
      {/* Customer Header. The home page carries its own bar, drawn to the
          approved render, so the site header steps out of the way there and the
          cart moves into that bar. */}
      {/* The home page carries its own bar, drawn to the approved render, so the
          site header steps out of the way there and the cart moves into that
          bar. That also means the header's sale strip never reaches the home
          page: it is rendered here, full width, so the sale is announced on the
          landing page like everywhere else. */}
      {pathname === '/' && saleLive && liveSale && <SaleStrip sale={liveSale} />}
      {pathname !== '/' && (
        <Header
          itemCount={itemCount}
          setIsCartOpen={setIsCartOpen}
          onNavigate={(path) => navigate(path)}
          currentPath={pathname}
          announcementText={content?.announcement_text}
        />
      )}

      {/* Main Storefront Views */}
      <main className="flex-1 w-full max-w-full overflow-x-clip">
        {pathname !== '/' && <StorefrontScrollProgress />}
        {/* / (Home) */}
        <ErrorBoundary resetKey={currentPath}>
        <React.Suspense fallback={<AdminLoadingSpinner />}>
        <div
          key={pathname}
          className={pathname === '/' ? 'oz-route-motion-root' : 'oz-page-motion oz-route-motion-root'}
        >
        {pathname === '/' && (
          <HomePage
            onNavigate={(path) => navigate(path)}
            onSelectProduct={(slug) => navigate(`/products/${slug}`)}
            cartCount={itemCount}
            onOpenCart={() => setIsCartOpen(true)}
          />
        )}

        {/* /products and /products?category=...&filter=... (works after refresh too) */}
        {pathname === '/products' && (
          <ProductsPage
            onSelectProduct={(slug) => navigate(`/products/${slug}`)}
            initialCategory={new URLSearchParams(search).get('category') || ''}
            initialFilter={new URLSearchParams(search).get('filter') || ''}
            initialSearch={new URLSearchParams(search).get('search') || ''}
          />
        )}

        {/* /products/:slug */}
        {isProductDetail && productSlug && (
          <ProductDetailPage
            slug={productSlug}
            onBack={() => navigate('/products')}
            onNavigate={(path) => navigate(path)}
          />
        )}

        {/* /category/:slug */}
        {pathname.startsWith('/category/') && (
          <CategoryPage
            slug={pathname.slice('/category/'.length)}
            onNavigate={(path) => navigate(path)}
            onSelectProduct={(slug) => navigate(`/products/${slug}`)}
          />
        )}

        {/* /guides and /guides/:slug */}
        {pathname === '/guides' && (
          <GuidesPage onNavigate={(path) => navigate(path)} />
        )}
        {pathname.startsWith('/guides/') && (
          <GuidePage
            slug={pathname.slice('/guides/'.length)}
            onNavigate={(path) => navigate(path)}
          />
        )}

        {/* /size-calculator */}
        {pathname === '/size-calculator' && (
          <SizeCalculatorPage onNavigate={(path) => navigate(path)} />
        )}

        {/* /cart */}
        {pathname === '/cart' && (
          <CartPage
            onNavigate={(path) => navigate(path)}
          />
        )}

        {/* /checkout */}
        {pathname === '/checkout' && (
          <CheckoutPage
            onNavigate={(path) => navigate(path)}
            onOrderSuccess={(orderNum, token) => {
              const url = token ? `/order-success/${orderNum}?t=${token}` : `/order-success/${orderNum}`;
              navigate(url);
            }}
          />
        )}

        {/* /order-success/:orderNumber */}
        {isOrderSuccess && orderNumber && (
          <OrderSuccessPage
            orderNumber={orderNumber}
            onNavigate={(path) => navigate(path)}
          />
        )}

        {/* /about */}
        {pathname === '/about' && (
          <AboutPage onNavigate={(path) => navigate(path)} />
        )}

        {/* /contact */}
        {pathname === '/contact' && (
          <ContactPage />
        )}

        {/* /policies/returns | /policies/shipping | /policies/exchange */}
        {pathname.startsWith('/policies/') && (
          <PolicyPage
            policy={
              pathname === '/policies/shipping'
                ? 'shipping'
                : pathname === '/policies/exchange'
                ? 'exchange'
                : 'returns'
            }
            onNavigate={(path) => navigate(path)}
          />
        )}

        {/* /track */}
        {pathname === '/track' && (
          <OrderTrackingPage onNavigate={(path) => navigate(path)} />
        )}

        {/* /account and its auth screens */}
        {pathname === '/account' && (
          <AccountPage onNavigate={(path) => navigate(path)} />
        )}
        {(pathname === '/account/login' || pathname === '/account/register' || pathname === '/account/forgot' || pathname === '/account/reset') && (
          <AccountAuthPage
            mode={
              pathname === '/account/register' ? 'register'
              : pathname === '/account/forgot' ? 'forgot'
              : pathname === '/account/reset' ? 'reset'
              : 'login'
            }
            onNavigate={(path) => navigate(path)}
          />
        )}
        {/* Any path that matches no route above */}
        {!isKnownRoute && (
          <NotFoundPage onNavigate={(path) => navigate(path)} />
        )}
        </div>
        </React.Suspense>
        </ErrorBoundary>

      </main>

      {/* Customer Footer */}
      <Footer onNavigate={(path) => navigate(path)} />

      {/* Floating Elements (WhatsApp, Social Bar & Cart Drawer) */}
      {/* The owner's contact number, on every page except home: on home it sits
          on top of the collection heading. */}
      {pathname !== '/' && (
        <WhatsAppFloatingButton
          hideOnMobile={Boolean(productSlug)}
          standDownWhileSelector={undefined}
        />
      )}
      <SocialBar variant="floating-mobile" />
      {pathname !== '/' && (
        <MobileBottomNav currentPath={currentPath} onNavigate={(path) => navigate(path)} />
      )}
      {(isCartOpen || cartDrawn) && <React.Suspense fallback={null}><CartDrawer onNavigate={navigate} /></React.Suspense>}
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <StoreProvider>
          <SaleProvider>
          <CartProvider>
            <AdminAuthProvider>
              <ErrorBoundary>
                <AppContent />
              </ErrorBoundary>
            </AdminAuthProvider>
          </CartProvider>
          </SaleProvider>
        </StoreProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}

export default App;

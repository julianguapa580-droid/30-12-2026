import { Component, lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import HomePage from "./pages/HomePage";
import { AuthProvider } from "./context/AuthContext";
import { ToastProvider } from "./components/ToastContainer";
import { api } from "./api/client";
import { FOOTER_CONTENT_UPDATED_EVENT } from "./constants/footerContent";
import { applySiteBranding } from "./utils/siteBrand";

const FleetPage = lazy(() => import("./pages/FleetPage"));
const TerminalPage = lazy(() => import("./pages/TerminalPage"));
const BookingPage = lazy(() => import("./pages/BookingPage"));
const AuthPage = lazy(() => import("./pages/AuthPage"));
const ProfilePage = lazy(() => import("./pages/ProfilePage"));
const AdminPage = lazy(() => import("./pages/AdminPage"));

class PageErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <div className="container page-top" role="alert">
      <h2>No se pudo cargar esta página</h2>
      <button className="btn btn-primary" onClick={() => window.location.reload()}>Recargar página</button>
    </div>;
    return this.props.children;
  }
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname]);
  return null;
}

function SiteBranding() {
  useEffect(() => {
    let active = true;
    const handleContentUpdate = (event) => {
      if (event.detail) applySiteBranding(event.detail);
    };

    window.addEventListener(FOOTER_CONTENT_UPDATED_EVENT, handleContentUpdate);
    api.getFooterContent()
      .then((response) => {
        if (active && response.footer) applySiteBranding(response.footer);
      })
      .catch((error) => console.error("No se pudo actualizar el nombre del sitio:", error));

    return () => {
      active = false;
      window.removeEventListener(FOOTER_CONTENT_UPDATED_EVENT, handleContentUpdate);
    };
  }, []);
  return null;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <ScrollToTop />
          <SiteBranding />
          <Navbar />
          <main style={{ minHeight: "80vh" }}>
            <PageErrorBoundary>
            <Suspense fallback={<div className="container page-top" role="status">Cargando página…</div>}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/flota" element={<FleetPage />} />
              <Route path="/terminal" element={<TerminalPage />} />
              <Route path="/reservas" element={<BookingPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/perfil" element={<ProfilePage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="*" element={<HomePage />} />
            </Routes>
            </Suspense>
            </PageErrorBoundary>
          </main>
          <Footer />
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

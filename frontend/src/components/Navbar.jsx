import { useEffect, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  Bus,
  Clock3,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  Ticket,
  User,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api } from "../api/client";
import { DEFAULT_FOOTER_CONTENT, FOOTER_CONTENT_UPDATED_EVENT } from "../constants/footerContent";
import { getSiteName } from "../utils/siteBrand";

export default function Navbar() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState(() => {
    try { return window.localStorage.getItem("llambayec-theme") === "dark" ? "dark" : "light"; }
    catch { return "light"; }
  });
  const [brandContent, setBrandContent] = useState(DEFAULT_FOOTER_CONTENT);
  const navigate = useNavigate();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { window.localStorage.setItem("llambayec-theme", theme); } catch {}
  }, [theme]);

  useEffect(() => {
    let active = true;
    const handleContentUpdate = (event) => {
      if (event.detail) setBrandContent({ ...DEFAULT_FOOTER_CONTENT, ...event.detail });
    };

    window.addEventListener(FOOTER_CONTENT_UPDATED_EVENT, handleContentUpdate);
    api.getFooterContent()
      .then((response) => {
        if (active && response.footer) {
          setBrandContent({ ...DEFAULT_FOOTER_CONTENT, ...response.footer });
        }
      })
      .catch((error) => console.error("No se pudo cargar la marca del sitio:", error));

    return () => {
      active = false;
      window.removeEventListener(FOOTER_CONTENT_UPDATED_EVENT, handleContentUpdate);
    };
  }, []);

  const handleLogout = async () => {
    await logout();
    setOpen(false);
    navigate("/");
  };

  const links = [
    { to: "/", label: "Inicio", icon: Bus },
    { to: "/flota", label: "Flota", icon: Bus },
    { to: "/terminal", label: "Horarios", icon: Clock3 },
    { to: "/reservas", label: "Reservas", icon: Ticket },
  ];

  return (
    <header className="navbar">
      <div className="container">
        <div className="nav-inner">
          <Link to="/" className="brand nav-wordmark" onClick={() => setOpen(false)}>
            {brandContent.brand_logo_image && <img className="nav-wordmark-logo" src={brandContent.brand_logo_image} alt="" />}
            <span className="nav-wordmark-text">
              <span className="nav-wordmark-name">{getSiteName(brandContent)}</span>
            </span>
          </Link>

          <nav className="nav-links" aria-label="Navegación principal">
            {links.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
              >
                {item.label}
              </NavLink>
            ))}
            {user?.role === "admin" && (
              <NavLink to="/admin" className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
                Administración
              </NavLink>
            )}
          </nav>

          <div className="nav-actions">
            <button
              type="button"
              className="theme-toggle"
              onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
              aria-label={theme === "dark" ? "Activar modo claro" : "Activar modo oscuro"}
              aria-pressed={theme === "dark"}
              title={theme === "dark" ? "Activar modo claro" : "Activar modo oscuro"}
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
              <span>{theme === "dark" ? "Modo claro" : "Modo oscuro"}</span>
            </button>
            {user ? (
              <>
                <Link to="/perfil" className="btn btn-ghost btn-sm desktop-only">
                  {user.role === "admin" ? <ShieldCheck size={15} /> : <User size={15} />}
                  {user.full_name.split(" ")[0]}
                </Link>
                <button type="button" onClick={handleLogout} className="btn btn-danger btn-sm desktop-only" aria-label="Cerrar sesión">
                  <LogOut size={15} />
                </button>
              </>
            ) : (
              <Link to="/auth" className="btn btn-primary btn-sm desktop-only">
                Ingresar
              </Link>
            )}

            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setOpen((p) => !p)}
              aria-label="Abrir menú"
            >
              {open ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {open && (
          <div className="mobile-drawer">
            {links.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className="nav-link"
                  style={{ display: "flex", alignItems: "center", gap: 10 }}
                  onClick={() => setOpen(false)}
                >
                  <Icon size={16} />
                  {item.label}
                </Link>
              );
            })}
            {user?.role === "admin" && (
              <Link
                to="/admin"
                className="nav-link"
                style={{ display: "flex", alignItems: "center", gap: 10 }}
                onClick={() => setOpen(false)}
              >
                <ShieldCheck size={16} />
                Administración
              </Link>
            )}
            <div className="mobile-drawer-divider" />
            {user ? (
              <>
                <Link to="/perfil" className="btn btn-ghost" onClick={() => setOpen(false)}>
                  <User size={16} />
                  Mi Perfil ({user.full_name.split(" ")[0]})
                </Link>
                <button type="button" onClick={handleLogout} className="btn btn-danger">
                  <LogOut size={16} />
                  Cerrar Sesión
                </button>
              </>
            ) : (
              <Link to="/auth" className="btn btn-primary" onClick={() => setOpen(false)}>
                Iniciar Sesión / Registrarse
              </Link>
            )}
          </div>
        )}
      </div>
    </header>
  );
}

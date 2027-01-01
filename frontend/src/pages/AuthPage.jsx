import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { KeyRound, LogIn, ShieldCheck, UserPlus } from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../components/ToastContainer";
import {
  DOC_TYPES,
  getDocTypeMeta,
  normalizeDocType,
  normalizeDocumentNumber,
  validateDocumentNumber,
} from "../utils/documents";

export default function AuthPage() {
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get("mode") || "login";
  const [mode, setMode] = useState(initialMode); // login | register | forgot | reset
  const [loading, setLoading] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [dni, setDni] = useState("");
  const [docType, setDocType] = useState("dni");
  const docMeta = getDocTypeMeta(docType);
  const [resetToken, setResetToken] = useState(searchParams.get("token") || "");
  const [devResetInfo, setDevResetInfo] = useState(null);

  const { login, register } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "login") {
        const user = await login(email, password);
        notify(`Bienvenido de vuelta, ${user.full_name}`, "success");
        navigate(user.role === "admin" ? "/admin" : "/perfil");
      } else if (mode === "register") {
        const cleanDocType = normalizeDocType(docType);
        const cleanDoc = normalizeDocumentNumber(dni, cleanDocType);
        if (cleanDoc) {
          const docError = validateDocumentNumber(cleanDoc, cleanDocType);
          if (docError) {
            notify(docError, "error");
            return;
          }
        }
        await register({ full_name: fullName, email, phone, dni: cleanDoc, doc_type: cleanDocType, password });
        notify("Cuenta creada exitosamente.", "success");
        navigate("/perfil");
      } else if (mode === "forgot") {
        const res = await api.forgotPassword(email);
        notify(res.message, "info");
        if (res.dev_reset_token) {
          setDevResetInfo(res);
          setResetToken(res.dev_reset_token);
        }
      } else if (mode === "reset") {
        const res = await api.resetPassword({ token: resetToken, new_password: password });
        notify(res.message, "success");
        setMode("login");
        setPassword("");
      }
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container page-top" style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "82vh" }}>
      <section className="panel auth-panel">
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <span className="section-eyebrow" style={{ margin: "0 auto 12px" }}>
            <ShieldCheck size={14} /> Acceso Seguro JWT
          </span>
          <h1 className="font-display" style={{ margin: 0, fontSize: "1.6rem" }}>
            {mode === "login" && "Iniciar Sesión"}
            {mode === "register" && "Crear Cuenta"}
            {mode === "forgot" && "Recuperar Contraseña"}
            {mode === "reset" && "Nueva Contraseña"}
          </h1>
        </div>

        <div className="tabs-bar" style={{ justifyContent: "center" }}>
          <button type="button" className={`tab-btn ${mode === "login" ? "active" : ""}`} onClick={() => setMode("login")}>
            <LogIn size={14} /> Ingresar
          </button>
          <button type="button" className={`tab-btn ${mode === "register" ? "active" : ""}`} onClick={() => setMode("register")}>
            <UserPlus size={14} /> Registro
          </button>
          <button type="button" className={`tab-btn ${mode === "forgot" ? "active" : ""}`} onClick={() => setMode("forgot")}>
            <KeyRound size={14} /> Recuperar
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {mode === "register" && (
            <>
              <div className="field">
                <label htmlFor="auth-name">Nombre Completo</label>
                <input id="auth-name" className="input" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Nombres y apellidos" />
              </div>
              <div className="grid-2" style={{ gap: 12 }}>
                <div className="field">
                  <label htmlFor="auth-phone">Teléfono</label>
                  <input id="auth-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="979000123" />
                </div>
                <div className="field">
                  <label htmlFor="auth-doc-type">Tipo de Documento</label>
                  <select
                    id="auth-doc-type"
                    className="select"
                    value={normalizeDocType(docType)}
                    onChange={(e) => setDocType(e.target.value)}
                  >
                    {DOC_TYPES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field">
                <label htmlFor="auth-dni">N.º de {docMeta.label} (opcional)</label>
                <input
                  id="auth-dni"
                  className="input"
                  inputMode={docMeta.inputMode}
                  maxLength={docMeta.maxLength}
                  value={dni}
                  onChange={(e) => setDni(e.target.value)}
                  placeholder={docMeta.placeholder}
                />
              </div>
            </>
          )}

          {mode !== "reset" && (
            <div className="field">
              <label htmlFor="auth-email">Correo Electrónico</label>
              <input id="auth-email" type="email" className="input" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="correo@ejemplo.com" />
            </div>
          )}

          {mode === "reset" && (
            <div className="field">
              <label htmlFor="auth-token">Token de Recuperación</label>
              <input id="auth-token" className="input" required value={resetToken} onChange={(e) => setResetToken(e.target.value)} />
            </div>
          )}

          {mode !== "forgot" && (
            <div className="field">
              <label htmlFor="auth-pass">{mode === "reset" ? "Nueva Contraseña (mín. 8 caracteres)" : "Contraseña"}</label>
              <input
                id="auth-pass"
                type="password"
                className="input"
                required
                minLength={mode === "login" ? 1 : 8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={loading} style={{ marginTop: 6 }}>
            {loading
              ? "Procesando..."
              : mode === "login"
                ? "Entrar a mi Cuenta"
                : mode === "register"
                  ? "Registrarme"
                  : mode === "forgot"
                    ? "Solicitar Recuperación"
                    : "Actualizar Contraseña"}
          </button>
        </form>

        {devResetInfo?.dev_reset_token && mode === "forgot" && (
          <div style={{ marginTop: 16, padding: 14, borderRadius: 12, background: "rgba(56,189,248,0.12)", border: "1px solid rgba(56,189,248,0.35)", fontSize: "0.82rem" }}>
            <div style={{ fontWeight: 700, color: "#7dd3fc", marginBottom: 4 }}>Aviso Entorno Local (sin SMTP)</div>
            <p style={{ margin: "0 0 8px", color: "#cbd5e1" }}>{devResetInfo.dev_notice}</p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode("reset")}>
              Ir a Restablecer con Token
            </button>
          </div>
        )}

        <div style={{ marginTop: 22, paddingTop: 16, borderTop: "1px solid rgba(148,163,184,0.16)", fontSize: "0.8rem", color: "var(--silver-muted)", lineHeight: 1.55 }}>
          <strong style={{ color: "#bae6fd" }}>Cuentas de prueba iniciales (DB real):</strong>
          <br />
          Cliente: <code>cliente@llambayecexpress.pe</code> / <code>Cliente2026!</code>
          <br />
          Admin: <code>admin@llambayecexpress.pe</code> / <code>Admin2026!</code>
        </div>
      </section>
    </div>
  );
}

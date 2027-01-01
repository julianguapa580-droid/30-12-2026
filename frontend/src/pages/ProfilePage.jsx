import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Download, KeyRound, ShieldCheck, Ticket, User, XCircle } from "lucide-react";
import { api, setStoredToken } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../components/ToastContainer";
import {
  DOC_TYPES,
  getDocTypeMeta,
  normalizeDocType,
  normalizeDocumentNumber,
  validateDocumentNumber,
} from "../utils/documents";

export default function ProfilePage() {
  const { user, updateUserLocal } = useAuth();
  const { notify } = useToast();

  const [bookings, setBookings] = useState([]);
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [dni, setDni] = useState(user?.dni || "");
  const [docType, setDocType] = useState(normalizeDocType(user?.doc_type));
  const docMeta = getDocTypeMeta(docType);
  const [saving, setSaving] = useState(false);

  const [currPass, setCurrPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const passwordField = useRef(null);

  useEffect(() => {
    if (user && window.location.hash === "#cambiar-contrasena") {
      passwordField.current?.focus();
    }
  }, [user]);

  const loadBookings = async () => {
    try {
      const res = await api.myBookings();
      setBookings(res.bookings || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
      setPhone(user.phone || "");
      setDni(user.dni || "");
      setDocType(normalizeDocType(user.doc_type));
      loadBookings();
    }
  }, [user]);

  if (!user) {
    return (
      <div className="container page-top" style={{ textAlign: "center", paddingTop: 150 }}>
        <h1 className="section-title">Acceso Requerido</h1>
        <p className="section-subtitle" style={{ margin: "12px auto 24px" }}>
          Inicia sesión para gestionar tu perfil, consultar tus reservas y descargar tus comprobantes en PDF.
        </p>
        <Link to="/auth" className="btn btn-primary">
          Iniciar Sesión
        </Link>
      </div>
    );
  }

  const saveProfile = async (e) => {
    e.preventDefault();
    const cleanDocType = normalizeDocType(docType);
    const cleanDoc = normalizeDocumentNumber(dni, cleanDocType);
    if (cleanDoc) {
      const docError = validateDocumentNumber(cleanDoc, cleanDocType);
      if (docError) {
        notify(docError, "error");
        return;
      }
    }
    setSaving(true);
    try {
      const res = await api.updateProfile({ full_name: fullName, phone, dni: cleanDoc, doc_type: cleanDocType });
      updateUserLocal(res.user);
      setDni(res.user.dni || "");
      setDocType(normalizeDocType(res.user.doc_type));
      notify("Perfil actualizado correctamente.", "success");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPass !== confirmPass) {
      notify("Las contraseñas nuevas no coinciden.", "error");
      return;
    }
    if (currPass === newPass) {
      notify("Elige una contraseña distinta de la actual.", "error");
      return;
    }
    setChangingPassword(true);
    try {
      const result = await api.changePassword({ current_password: currPass, new_password: newPass });
      if (result.token) setStoredToken(result.token);
      setCurrPass("");
      setNewPass("");
      setConfirmPass("");
      setShowPasswords(false);
      notify("Contraseña actualizada correctamente.", "success");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setChangingPassword(false);
    }
  };

  const handleCancel = async (id) => {
    try {
      await api.cancelBooking(id);
      notify("Reserva cancelada y asientos liberados.", "success");
      loadBookings();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  return (
    <div className="container page-top">
      <div className="section-header">
        <span className="section-eyebrow">
          {user.role === "admin" ? <ShieldCheck size={14} /> : <User size={14} />} Mi Cuenta
        </span>
        <h1 className="section-title">{user.full_name}</h1>
        <p className="section-subtitle">
          {user.email} • Rol: <strong>{user.role === "admin" ? "Administrador" : "Cliente"}</strong>
        </p>
      </div>

      <div className="grid-2" style={{ marginBottom: 28 }}>
        <form className="glass-panel" style={{ padding: 24 }} onSubmit={saveProfile}>
          <h2 className="font-display" style={{ fontSize: "1.05rem", margin: "0 0 16px" }}>
            Datos Personales
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="field">
              <label>Nombre Completo</label>
              <input className="input" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="grid-2" style={{ gap: 12 }}>
              <div className="field">
                <label htmlFor="profile-phone">Teléfono</label>
                <input id="profile-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="profile-doc-type">Tipo de Documento</label>
                <select
                  id="profile-doc-type"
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
              <label htmlFor="profile-doc-number">N.º de {docMeta.label}</label>
              <input
                id="profile-doc-number"
                className="input"
                inputMode={docMeta.inputMode}
                maxLength={docMeta.maxLength}
                value={dni}
                onChange={(e) => setDni(e.target.value)}
                placeholder={docMeta.placeholder}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Guardando..." : "Guardar Cambios"}
            </button>
          </div>
        </form>

        <form id="cambiar-contrasena" className="glass-panel" style={{ padding: 24, scrollMarginTop: 100 }} onSubmit={handleChangePassword}>
          <h2 className="font-display" style={{ fontSize: "1.05rem", margin: "0 0 16px", display: "flex", alignItems: "center", gap: 8 }}>
            <KeyRound size={17} color="#38bdf8" /> Seguridad de Contraseña
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="field">
              <label htmlFor="current-password">Contraseña actual</label>
              <input id="current-password" ref={passwordField} autoComplete="current-password" type={showPasswords ? "text" : "password"} className="input" required value={currPass} onChange={(e) => setCurrPass(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="new-password">Nueva contraseña (mín. 8 caracteres)</label>
              <input id="new-password" autoComplete="new-password" type={showPasswords ? "text" : "password"} className="input" required minLength={8} maxLength={128} value={newPass} onChange={(e) => setNewPass(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="confirm-password">Confirmar nueva contraseña</label>
              <input id="confirm-password" autoComplete="new-password" type={showPasswords ? "text" : "password"} className="input" required minLength={8} maxLength={128} value={confirmPass} onChange={(e) => setConfirmPass(e.target.value)} />
            </div>
            <label><input type="checkbox" checked={showPasswords} onChange={(e) => setShowPasswords(e.target.checked)} /> Mostrar contraseñas</label>
            <button type="submit" className="btn btn-primary" disabled={changingPassword}>
              {changingPassword ? "Actualizando…" : "Cambiar contraseña"}
            </button>
          </div>
        </form>
      </div>

      <div className="glass-panel" style={{ padding: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <h2 className="font-display" style={{ fontSize: "1.1rem", margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <Ticket size={18} color="#38bdf8" /> Historial de Reservas & Comprobantes ({bookings.length})
          </h2>
          <Link to="/reservas" className="btn btn-primary btn-sm">
            Nueva Reserva
          </Link>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Código</th>
                <th>Ruta</th>
                <th>Fecha / Hora</th>
                <th>Asientos</th>
                <th>Pago</th>
                <th>Total</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td>
                    <strong style={{ color: "var(--neon-blue)" }}>{b.code}</strong>
                  </td>
                  <td>
                    {b.schedule?.origin} → {b.schedule?.destination}
                  </td>
                  <td>
                    {b.schedule?.departure_date} <span style={{ color: "#7dd3fc" }}>{b.schedule?.departure_time}</span>
                  </td>
                  <td>{b.seats.map((s) => `#${s.seat_number}`).join(", ")}</td>
                  <td>{b.latest_payment ? `${b.latest_payment.provider.toUpperCase()} (${b.latest_payment.status})` : "Sin pago"}</td>
                  <td>
                    <strong>S/ {b.total_amount.toFixed(2)}</strong>
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        b.status === "confirmed" ? "badge-emerald" : b.status === "cancelled" ? "badge-rose" : "badge-amber"
                      }`}
                    >
                      {b.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => api.downloadReceipt(b.code).catch((e) => notify(e.message, "error"))}
                      >
                        <Download size={14} /> PDF
                      </button>
                      {b.status !== "cancelled" && (
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => handleCancel(b.id)}>
                          <XCircle size={14} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {bookings.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: "center", padding: 26, color: "var(--silver-muted)" }}>
                    Aún no tienes reservas registradas.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

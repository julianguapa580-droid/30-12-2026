import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Bus,
  CheckCircle2,
  CreditCard,
  Download,
  Lock,
  Search,
  ShieldCheck,
  Ticket,
  Users,
  ArrowRight,
  CalendarDays,
  MapPin,
  Clock3,
  Check,
  ArrowLeftRight,
} from "lucide-react";
import { api } from "../api/client";
import SeatMap from "../components/SeatMap";
const CabinViewer = lazy(() => import("../components/CabinViewer"));
import "./BookingPage.css";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../components/ToastContainer";
import { peruToday } from "../utils/peruDate";
import {
  DOC_TYPES,
  getDocTypeMeta,
  normalizeDocType,
  normalizeDocumentNumber,
  validateDocumentNumber,
} from "../utils/documents";

function makeIdempotencyKey() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return `lmb-${crypto.randomUUID()}`;
  return `lmb-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export default function BookingPage() {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { notify } = useToast();

  const [routesMeta, setRoutesMeta] = useState({ origins: [], destinations: [], routes: [] });
  const [origin, setOrigin] = useState(searchParams.get("origin") || "");
  const [destination, setDestination] = useState(searchParams.get("destination") || "");
  const [depDate, setDepDate] = useState(searchParams.get("date") || "");

  const [schedules, setSchedules] = useState([]);
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const [selectedSchedule, setSelectedSchedule] = useState(null);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [passengers, setPassengers] = useState({});
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [createdBooking, setCreatedBooking] = useState(null);
  const [bookingToken, setBookingToken] = useState("");

  // Payment state
  const [payConfig, setPayConfig] = useState(null);
  const [seat3dEnabled, setSeat3dEnabled] = useState(false);
  const [provider, setProvider] = useState("yape");
  const [operationCode, setOperationCode] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => makeIdempotencyKey());
  const [paying, setPaying] = useState(false);
  const [paymentResult, setPaymentResult] = useState(null);

  useEffect(() => {
    if (user) {
      setContactEmail((prev) => prev || user.email);
      setContactPhone((prev) => prev || user.phone || "");
    }
  }, [user]);

  useEffect(() => {
    api.getRoutes().then((res) => setRoutesMeta(res)).catch(() => {});
    api.getPaymentConfig().then((cfg) => setPayConfig(cfg)).catch(() => {});
    const refreshDisplay = () => api.getSeatDisplay().then(r => setSeat3dEnabled(r.seat_3d_enabled === true)).catch(() => setSeat3dEnabled(false));
    refreshDisplay();
    window.addEventListener("focus", refreshDisplay);
    return () => window.removeEventListener("focus", refreshDisplay);
  }, []);

  const searchTrips = async (custom = null) => {
    setLoadingSchedules(true);
    try {
      const params = custom || { origin, destination, date: depDate };
      const res = await api.getSchedules(params);
      setSchedules(res.schedules || []);
      setShowAll(false);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoadingSchedules(false);
    }
  };

  useEffect(() => {
    searchTrips({ origin, destination, date: depDate });
    const preSched = searchParams.get("schedule");
    if (preSched) {
      loadScheduleDetail(Number(preSched));
    }
    const code = searchParams.get("code");
    if (code) {
      let token = "";
      try { token = sessionStorage.getItem(`booking-token:${code}`) || ""; } catch {}
      api.lookupBooking(code, token).then(({ booking }) => {
        setBookingToken(token);
        setCreatedBooking(booking);
        if (booking.latest_payment) setPaymentResult({ payment: booking.latest_payment, message: booking.latest_payment.status_detail });
      }).catch(err => notify(err.message, "error"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadScheduleDetail = async (id) => {
    try {
      const res = await api.getSchedule(id);
      setSelectedSchedule(res.schedule);
      setSelectedSeats([]);
      setPassengers({});
      setCreatedBooking(null);
      setBookingToken("");
      setPaymentResult(null);
      setIdempotencyKey(makeIdempotencyKey());
      return true;
    } catch (err) {
      notify(err.message, "error");
      return false;
    }
  };

  const handleToggleSeat = (seatNum) => {
    if (!selectedSchedule) return;
    if (selectedSchedule.occupied_seats?.includes(seatNum)) {
      notify(`El asiento #${seatNum} ya está ocupado.`, "error");
      return;
    }
    if (selectedSchedule.blocked_seats?.includes(seatNum)) {
      notify(`El asiento #${seatNum} está reservado por administración.`, "info");
      return;
    }
    setSelectedSeats((prev) => {
      if (prev.includes(seatNum)) {
        const next = prev.filter((n) => n !== seatNum);
        return next;
      }
      if (prev.length >= 12) {
        notify("Puedes seleccionar hasta 12 asientos por reserva.", "info");
        return prev;
      }
      const next = [...prev, seatNum].sort((a, b) => a - b);
      // Prefill first passenger if user is signed in
      if (!passengers[seatNum]) {
        setPassengers((p) => ({
          ...p,
          [seatNum]: {
            passenger_name: next.length === 1 && user ? user.full_name : "",
            passenger_dni: next.length === 1 && user ? user.dni || "" : "",
            passenger_doc_type: next.length === 1 && user ? normalizeDocType(user.doc_type) : "dni",
            passenger_email: next.length === 1 && user ? user.email : "",
          },
        }));
      }
      return next;
    });
  };

  const updatePassenger = (seatNum, field, val) => {
    setPassengers((prev) => ({
      ...prev,
      [seatNum]: {
        ...(prev[seatNum] || {
          passenger_name: "",
          passenger_dni: "",
          passenger_doc_type: "dni",
          passenger_email: "",
        }),
        [field]: val,
      },
    }));
  };

  const totalPrice = useMemo(() => {
    if (!selectedSchedule) return 0;
    return selectedSeats.reduce((sum, number) => sum + (selectedSchedule.seat_prices?.[number] ?? selectedSchedule.price), 0);
  }, [selectedSchedule, selectedSeats]);

  const handleCreateBooking = async (e) => {
    e.preventDefault();
    if (!selectedSchedule || selectedSeats.length === 0) {
      notify("Selecciona un horario y al menos un asiento disponible.", "error");
      return;
    }
    if (!contactEmail || !contactPhone) {
      notify("Ingresa tu correo y teléfono de contacto.", "error");
      return;
    }
    const seatsPayload = selectedSeats.map((num) => {
      const passengerDocType = normalizeDocType(passengers[num]?.passenger_doc_type);
      return {
        seat_number: num,
        passenger_name: (passengers[num]?.passenger_name || "").trim(),
        passenger_dni: normalizeDocumentNumber(passengers[num]?.passenger_dni || "", passengerDocType),
        passenger_doc_type: passengerDocType,
        passenger_email: (passengers[num]?.passenger_email || contactEmail).trim(),
      };
    });
    for (const seat of seatsPayload) {
      if (seat.passenger_name.length < 2) {
        notify(`Ingresa el nombre completo del pasajero del asiento #${seat.seat_number}.`, "error");
        return;
      }
      const docError = validateDocumentNumber(seat.passenger_dni, seat.passenger_doc_type);
      if (docError) {
        notify(`Asiento #${seat.seat_number}: ${docError}`, "error");
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await api.createBooking({
        schedule_id: selectedSchedule.id,
        contact_email: contactEmail.trim(),
        contact_phone: contactPhone.trim(),
        notes: notes.trim(),
        seats: seatsPayload,
      });
      setCreatedBooking(res.booking);
      setBookingToken(res.access_token || "");
      if (res.access_token) {
        try { sessionStorage.setItem(`booking-token:${res.booking.code}`, res.access_token); } catch {}
      }
      setIdempotencyKey(makeIdempotencyKey());
      notify(`Reserva ${res.booking.code} creada. Completa el pago para confirmar tus asientos.`, "success");
    } catch (err) {
      notify(err.message, "error");
      if (err.data?.conflict_seats) {
        loadScheduleDetail(selectedSchedule.id);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePay = async (e) => {
    e.preventDefault();
    if (!createdBooking) return;
    if ((provider === "yape" || provider === "plin") && operationCode.trim().length < 4) {
      notify(`Ingresa el código de operación ${provider.toUpperCase()} después de transferir.`, "error");
      return;
    }
    setPaying(true);
    try {
      const res = await api.initiatePayment({
        booking_id: createdBooking.id,
        provider,
        idempotency_key: idempotencyKey,
        operation_code: operationCode.trim(),
      }, bookingToken);
      setPaymentResult(res);
      if (res.booking) setCreatedBooking(res.booking);
      if (res.checkout_url) {
        notify("Redirigiendo a la pasarela de pago segura...", "info");
        window.location.assign(res.checkout_url);
      } else {
        notify(res.message || "Operación registrada correctamente.", "success");
      }
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setPaying(false);
    }
  };

  const providerInfo = payConfig?.providers?.[provider];

  const chooseSchedule = async (id) => {
    if (selectedSchedule?.id === id || await loadScheduleDetail(id)) {
      requestAnimationFrame(() => document.getElementById("seat-selection")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  };

  return (
    <div className="container page-top booking-page">
      <header className="booking-intro">
        <div className="booking-kicker"><Ticket size={15}/> Venta de pasajes</div>
        <h1>Reserva tu viaje</h1>
        <p>Consulta las salidas disponibles y elige tu asiento a bordo.</p>
        <div className="booking-steps" aria-label="Pasos de la reserva">
          {["Elige tu salida", "Selecciona asientos", "Datos y pago"].map((label, i) => (
            <div key={label} className={(createdBooking ? 2 : selectedSchedule ? 1 : 0) >= i ? "current" : ""}>
              <span>{i + 1}</span>{label}
            </div>
          ))}
        </div>
      </header>

      <form className="booking-search-form" onSubmit={(e) => {
        e.preventDefault();
        setSelectedSchedule(null);
        setSelectedSeats([]);
        setCreatedBooking(null);
        setPaymentResult(null);
        searchTrips();
      }}>
        <div className="field">
          <label htmlFor="bk-origin"><MapPin size={15}/> Origen</label>
          <select id="bk-origin" className="select" value={origin} onChange={(e) => setOrigin(e.target.value)}>
            <option value="">Todos los orígenes</option>
            {routesMeta.origins.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
        <button className="booking-swap" type="button" aria-label="Intercambiar origen y destino" onClick={() => { setOrigin(destination); setDestination(origin); }}><ArrowLeftRight size={17}/></button>
        <div className="field">
          <label htmlFor="bk-dest"><MapPin size={15}/> Destino</label>
          <select id="bk-dest" className="select" value={destination} onChange={(e) => setDestination(e.target.value)}>
            <option value="">Todos los destinos</option>
            {routesMeta.destinations.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="bk-date"><CalendarDays size={15}/> Fecha de viaje</label>
          <input id="bk-date" type="date" className="input" min={peruToday()} value={depDate} onChange={(e) => setDepDate(e.target.value)}/>
        </div>
        <button type="submit" className="booking-search-button" disabled={loadingSchedules}><Search size={17}/> {loadingSchedules ? "Buscando…" : "Buscar salidas"}</button>
      </form>

      <section className="booking-results" aria-label="Salidas disponibles">
        <div className="booking-results-heading">
          <div><div className="booking-kicker">Horarios</div><h2>Salidas disponibles</h2></div>
          <span>{schedules.length} resultados</span>
        </div>
        <div className="booking-schedules">
          {(showAll ? schedules : schedules.slice(0, 6)).map(s => {
            const active = selectedSchedule?.id === s.id;
            return <article className={"booking-trip" + (active ? " active" : "")} key={s.id}>
              <div className="trip-top"><span><CalendarDays size={14}/> {s.departure_date}</span><span className="trip-availability">{s.available_count} libres</span></div>
              <h3>{s.origin} <ArrowRight size={17}/> {s.destination}</h3>
              <div className="trip-time"><Clock3 size={15}/> <strong>{s.departure_time}</strong> – {s.arrival_time}</div>
              <div className="trip-bus"><Bus size={15}/> {s.bus?.name} · {s.platform}</div>
              <div className="trip-footer"><strong>Desde S/ {s.price.toFixed(2)}</strong>
                <button type="button" onClick={() => chooseSchedule(s.id)} disabled={s.available_count === 0}>
                  {active ? <><Check size={15}/> Elegido</> : <>Elegir <ArrowRight size={15}/></>}
                </button>
              </div>
            </article>;
          })}
          {schedules.length === 0 && !loadingSchedules && <p className="booking-empty">No encontramos salidas con estos filtros. Cambia la búsqueda e inténtalo de nuevo.</p>}
        </div>
        {schedules.length > 6 && <button type="button" className="booking-more" onClick={() => setShowAll(!showAll)}>{showAll ? "Mostrar menos" : "Ver todas las salidas"}</button>}
      </section>

      {/* STEP 3: SEAT MAP & PASSENGERS */}
      {selectedSchedule && !createdBooking && (
        <>
        <div id="seat-selection" className="booking-selected-trip">
          <div><div className="booking-kicker">Salida elegida</div><strong>{selectedSchedule.origin} <ArrowRight size={16}/> {selectedSchedule.destination}</strong></div>
          <span><CalendarDays size={15}/> {selectedSchedule.departure_date} · {selectedSchedule.departure_time}</span>
          <span><Bus size={15}/> {selectedSchedule.bus?.name}</span>
          <b>Piso 1 · S/ {(selectedSchedule.price_first_floor ?? selectedSchedule.price).toFixed(2)} <small> / </small> Piso 2 · S/ {(selectedSchedule.price_second_floor ?? selectedSchedule.price).toFixed(2)}</b>
        </div>
        <div className="booking-workspace">
          <div className="booking-viewer-column">
            {seat3dEnabled ? <Suspense fallback={<div role="status">Cargando visor de asientos…</div>}><CabinViewer
              capacity={selectedSchedule.capacity}
              seatNumbers={selectedSchedule.bus?.seat_numbers}
              vipSeatCount={selectedSchedule.bus?.vip_seat_count}
              occupiedSeats={selectedSchedule.occupied_seats || []}
              blockedSeats={selectedSchedule.blocked_seats || []}
              selectedSeats={selectedSeats}
              onToggleSeat={handleToggleSeat}
            /></Suspense> : <SeatMap
              capacity={selectedSchedule.capacity}
              seatNumbers={selectedSchedule.bus?.seat_numbers}
              vipSeatCount={selectedSchedule.bus?.vip_seat_count}
              occupiedSeats={selectedSchedule.occupied_seats || []}
              blockedSeats={selectedSchedule.blocked_seats || []}
              selectedSeats={selectedSeats}
              onToggleSeat={handleToggleSeat}
            />}
          </div>

          <form className="glass-panel booking-passengers" onSubmit={handleCreateBooking}>
            <h2 className="font-display" style={{ fontSize: "1.08rem", margin: "0 0 16px", display: "flex", alignItems: "center", gap: 8 }}>
              <Users size={18} color="#173e62" /> Datos de pasajeros
            </h2>

            <div className="grid-2" style={{ gap: 12, marginBottom: 16 }}>
              <div className="field">
                <label htmlFor="ct-email">Correo de Contacto</label>
                <input
                  id="ct-email"
                  type="email"
                  required
                  className="input"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="tucorreo@ejemplo.com"
                />
              </div>
              <div className="field">
                <label htmlFor="ct-phone">Teléfono / WhatsApp</label>
                <input
                  id="ct-phone"
                  type="tel"
                  required
                  className="input"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="979000123"
                />
              </div>
            </div>

            {selectedSeats.length === 0 ? (
              <div style={{ padding: 18, borderRadius: 12, border: "1px dashed rgba(56,189,248,0.4)", color: "var(--silver-muted)", textAlign: "center", marginBottom: 16 }}>
                Selecciona uno o más asientos disponibles para ingresar los datos de cada pasajero.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 16 }}>
                {selectedSeats.map((num) => {
                  const docType = normalizeDocType(passengers[num]?.passenger_doc_type);
                  const docMeta = getDocTypeMeta(docType);
                  return (
                    <div
                      key={num}
                      className="passenger-card"
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: "#f3f6f9",
                        border: "1px solid rgba(56,189,248,0.28)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                        <span className="badge badge-blue">Asiento #{num}</span>
                        <span style={{ fontWeight: 700, color: "#254e72" }}>Piso {selectedSchedule.seat_floors?.[num] ?? ""} · S/ {(selectedSchedule.seat_prices?.[num] ?? selectedSchedule.price).toFixed(2)}</span>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        <div className="field">
                          <label htmlFor={`passenger-name-${num}`}>Nombre Completo</label>
                          <input
                            id={`passenger-name-${num}`}
                            type="text"
                            required
                            className="input"
                            value={passengers[num]?.passenger_name || ""}
                            onChange={(e) => updatePassenger(num, "passenger_name", e.target.value)}
                            placeholder="Nombres y apellidos"
                          />
                        </div>
                        <div className="field">
                          <label htmlFor={`passenger-doc-${num}`}>Documento de Identidad</label>
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            <select
                              aria-label={`Tipo de documento del asiento #${num}`}
                              className="select"
                              style={{ flex: "0 1 205px", minWidth: 170 }}
                              value={docType}
                              onChange={(e) => updatePassenger(num, "passenger_doc_type", e.target.value)}
                            >
                              {DOC_TYPES.map((item) => (
                                <option key={item.value} value={item.value}>
                                  {item.label}
                                </option>
                              ))}
                            </select>
                            <input
                              id={`passenger-doc-${num}`}
                              type="text"
                              required
                              className="input"
                              style={{ flex: "1 1 160px", minWidth: 0 }}
                              inputMode={docMeta.inputMode}
                              maxLength={docMeta.maxLength}
                              value={passengers[num]?.passenger_dni || ""}
                              onChange={(e) => updatePassenger(num, "passenger_dni", e.target.value)}
                              placeholder={docMeta.placeholder}
                              aria-label={`Número de documento del asiento #${num}`}
                            />
                          </div>
                          <small style={{ color: "var(--silver-muted)", fontSize: "0.72rem" }}>
                            {docMeta.label}: {docMeta.hint}
                          </small>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="field" style={{ marginBottom: 18 }}>
              <label htmlFor="bk-notes">Notas (opcional)</label>
              <input
                id="bk-notes"
                type="text"
                className="input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Equipaje especial, asistencia, etc."
              />
            </div>

            <div
              className="booking-total"
              style={{
                padding: 16,
                borderRadius: 14,
                background: "rgba(14,165,233,0.12)",
                border: "1px solid rgba(56,189,248,0.35)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 18,
              }}
            >
              <div>
                <div style={{ fontSize: "0.78rem", color: "#bae6fd" }}>
                  {selectedSeats.length} asiento(s) · Precio según piso
                </div>
                <div style={{ fontSize: "0.8rem", color: "var(--silver-muted)" }}>Incluye comprobante PDF</div>
              </div>
              <div className="font-display" style={{ fontSize: "1.65rem", fontWeight: 800, color: "#fff" }}>
                S/ {totalPrice.toFixed(2)}
              </div>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: "100%" }} disabled={submitting || selectedSeats.length === 0}>
              {submitting ? "Registrando reserva..." : "Confirmar Reserva y Continuar al Pago"}
            </button>
          </form>
        </div>
        </>
      )}

      {/* STEP 4: PAYMENT & RECEIPT */}
      {createdBooking && (
        <div className="glass-panel booking-receipt" style={{ padding: 28, marginTop: 10 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 14, marginBottom: 20 }}>
            <div>
              <span className="badge badge-emerald" style={{ marginBottom: 8 }}>
                <CheckCircle2 size={13} /> Reserva Registrada en Base de Datos
              </span>
              <h2 className="font-display" style={{ margin: 0, fontSize: "1.5rem" }}>
                Código: <span style={{ color: "var(--neon-blue)" }}>{createdBooking.code}</span>
              </h2>
              <p style={{ margin: "6px 0 0", color: "var(--silver-muted)", fontSize: "0.9rem" }}>
                Asientos: {createdBooking.seats.map((s) => `#${s.seat_number}`).join(", ")} • Total:{" "}
                <strong style={{ color: "#fff" }}>S/ {createdBooking.total_amount.toFixed(2)}</strong>
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => api.downloadReceipt(createdBooking.code, bookingToken).catch((e) => notify(e.message, "error"))}
            >
              <Download size={16} /> Descargar Comprobante PDF
            </button>
          </div>

          {!paymentResult ? (
            <form onSubmit={handlePay}>
              <h3 className="font-display" style={{ fontSize: "1rem", margin: "0 0 12px", display: "flex", alignItems: "center", gap: 8 }}>
                <CreditCard size={18} color="#38bdf8" /> Selecciona Método de Pago
              </h3>

              <div className="grid-3" style={{ gap: 12, marginBottom: 18 }}>
                {["yape", "plin", "mercadopago", "stripe", "culqi", ...(payConfig?.sandbox_enabled ? ["sandbox"] : [])].map((key) => {
                  const info = payConfig?.providers?.[key];
                  const enabled = info?.enabled;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setProvider(key)}
                      disabled={enabled === false}
                      className={`btn ${provider === key ? "btn-primary" : "btn-ghost"}`}
                      style={{
                        justifyContent: "space-between",
                        opacity: enabled === false ? 0.65 : 1,
                        cursor: enabled === false ? "not-allowed" : "pointer",
                      }}
                    >
                      <span>{info?.label || key.toUpperCase()}</span>
                      {!enabled && (
                        <span className="badge badge-amber">
                          {key === "yape" || key === "plin" ? "No configurado" : "Requiere API"}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {(provider === "yape" || provider === "plin") && (
                providerInfo?.enabled ? (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "auto 1fr",
                    gap: 20,
                    alignItems: "center",
                    padding: 18,
                    borderRadius: 14,
                    background: "rgba(4,12,32,0.75)",
                    border: "1px solid rgba(56,189,248,0.3)",
                    marginBottom: 18,
                  }}
                >
                  <img
                    src={`${api.baseUrl}/payments/qr/${provider}`}
                    alt={`QR oficial de cobro ${provider.toUpperCase()}`}
                    style={{ width: 132, height: 132, borderRadius: 12, border: "2px solid var(--neon-blue)" }}
                  />
                  <div>
                    <div className="font-display" style={{ fontSize: "1rem", marginBottom: 6 }}>
                      Pago manual con {provider.toUpperCase()}
                    </div>
                    <p style={{ margin: "0 0 8px", fontSize: "0.88rem", color: "#cbd5e1" }}>
                      Número: <strong>{providerInfo.phone}</strong>
                      {providerInfo.holder && <> • Titular: <strong>{providerInfo.holder}</strong></>}
                    </p>
                    <p style={{ margin: "0 0 10px", fontSize: "0.82rem", color: "var(--silver-muted)" }}>
                      Transfiere S/ {createdBooking.total_amount.toFixed(2)} e ingresa abajo el número de operación. El
                      pago quedará en estado <em>Pendiente de verificación</em> hasta que administración lo confirme.
                    </p>
                    <div className="field" style={{ maxWidth: 320 }}>
                      <label htmlFor="op-code">Código de Operación {provider.toUpperCase()}</label>
                      <input
                        id="op-code"
                        type="text"
                        required
                        className="input"
                        value={operationCode}
                        onChange={(e) => setOperationCode(e.target.value)}
                        placeholder="Ej: 48291034"
                      />
                    </div>
                  </div>
                </div>
                ) : (
                  <div className="glass-panel" style={{ padding: 16, marginBottom: 18 }}>
                    <strong>{provider?.toUpperCase()} todavía no está configurado.</strong>
                    <p style={{ margin: "6px 0 0", color: "var(--silver-muted)", fontSize: "0.88rem" }}>
                      El administrador debe registrar el número y subir el QR oficial de cobro antes de habilitar este método.
                    </p>
                  </div>
                )
              )}

              {provider !== "yape" && provider !== "plin" && provider !== "sandbox" && !providerInfo?.enabled && (
                <div
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    background: "rgba(245,158,11,0.12)",
                    border: "1px solid rgba(245,158,11,0.4)",
                    color: "#fde68a",
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    marginBottom: 16,
                    fontSize: "0.88rem",
                  }}
                >
                  <AlertTriangle size={18} />
                  <span>
                    Esta pasarela aún no tiene clave API configurada en <code>backend/.env</code>. Para no simular cobros
                    falsos, configura tus credenciales reales o usa Yape/Plin con verificación administrativa.
                  </span>
                </div>
              )}

              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: "0.78rem", color: "var(--silver-muted)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <Lock size={14} color="#10b981" /> Clave idempotencia anti-duplicados: <code>{idempotencyKey.slice(0, 18)}…</code>
                </span>
                <button type="submit" className="btn btn-primary" disabled={paying}>
                  <ShieldCheck size={16} /> {paying ? "Procesando..." : `Enviar Pago (${provider.toUpperCase()})`}
                </button>
              </div>
            </form>
          ) : (
            <div
              style={{
                padding: 20,
                borderRadius: 14,
                background: "rgba(16,185,129,0.12)",
                border: "1px solid rgba(16,185,129,0.4)",
              }}
            >
              <div className="font-display" style={{ fontSize: "1.1rem", color: "#6ee7b7", marginBottom: 6 }}>
                Transacción Registrada — {paymentResult.payment?.status?.toUpperCase()}
              </div>
              <p style={{ margin: "0 0 14px", color: "#e2e8f0", fontSize: "0.92rem" }}>
                {paymentResult.message || paymentResult.payment?.status_detail}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                {paymentResult.payment?.status === "pending" && paymentResult.payment?.checkout_url && (
                  <button type="button" className="btn btn-primary btn-sm"
                    onClick={() => window.location.assign(paymentResult.payment.checkout_url)}>
                    Continuar el pago
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => api.downloadReceipt(createdBooking.code, bookingToken).catch((e) => notify(e.message, "error"))}
                >
                  <Download size={15} /> Descargar Comprobante PDF
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setCreatedBooking(null);
                    setPaymentResult(null);
                    if (selectedSchedule) loadScheduleDetail(selectedSchedule.id);
                  }}
                >
                  Realizar Otra Reserva
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

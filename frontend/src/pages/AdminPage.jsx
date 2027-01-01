import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Area,
  AreaChart,
} from "recharts";
import {
  BarChart3,
  Bus,
  CalendarClock,
  Check,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  Grid3x3,
  KeyRound,
  MapPin,
  Pencil,
  Plus,
  ShieldCheck,
  Ticket,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../components/ToastContainer";
import { docTypeShortLabel } from "../utils/documents";
import { peruToday } from "../utils/peruDate";
import SeatMap from "../components/SeatMap";
import SeatNumberEditor from "../components/SeatNumberEditor";
import {
  DEFAULT_FOOTER_CONTENT,
  FOOTER_CONTENT_UPDATED_EVENT,
} from "../constants/footerContent";
import { buildSiteTitle } from "../utils/siteBrand";

const MAX_LOGO_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_LOGO_OUTPUT_BYTES = 768 * 1024;
const MAX_FLEET_PHOTO_OUTPUT_BYTES = 384 * 1024;
const DEFAULT_FLEET_PHOTO_SOURCES = {
  home_fleet_bus_image: "/images/peru-intercity-coach.jpg",
  home_fleet_interior_image: "/images/coach-interior-seats.jpg",
};

const EMPTY_BUS_FORM = {
  name: "",
  plate: "",
  model_key: "imperio",
  brand_model: "Scania Paradiso G8",
  service_class: "VIP 180°",
  capacity: 60,
  vip_seat_count: 12,
  color_hex: "#0ea5e9",
  glb_url: "",
  amenities: "Wi-Fi Starlink, Asientos 180°, Pantallas 4K, USB-C",
  status: "active",
};

const EMPTY_ROUTE_FORM = {
  origin: "",
  destination: "",
  distance_km: 250,
  duration_hours: 4.5,
  base_price: 85,
  description: "",
  is_active: true,
};

const EMPTY_SCHEDULE_FORM = {
  route_id: "",
  bus_id: "",
  departure_date: peruToday(),
  departure_time: "21:00",
  arrival_time: "06:30",
  platform: "Andén 1",
  price: 120,
  price_first_floor: 120,
  price_second_floor: 120,
  status: "scheduled",
};

const BUS_STATUS_LABELS = { active: "Activo", maintenance: "Mantenimiento", retired: "Retirado" };
const BUS_STATUS_BADGES = { active: "badge-emerald", maintenance: "badge-amber", retired: "badge-rose" };
const SCHEDULE_STATUS_LABELS = {
  scheduled: "Programado",
  boarding: "Embarcando",
  departed: "En ruta",
  completed: "Completado",
  cancelled: "Cancelado",
};
const SCHEDULE_STATUS_BADGES = {
  scheduled: "badge-blue",
  boarding: "badge-emerald",
  departed: "badge-amber",
  completed: "badge-blue",
  cancelled: "badge-rose",
};

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("No se pudo procesar la imagen."));
    };
    reader.onerror = () => reject(new Error("No se pudo leer la imagen procesada."));
    reader.readAsDataURL(blob);
  });
}

async function normalizeSiteImage(file, { maxOutputBytes = MAX_LOGO_OUTPUT_BYTES, maxDimension = 1400 } = {}) {
  const imageUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("El navegador no pudo abrir este formato de imagen."));
      image.src = imageUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
    let width = Math.max(1, Math.round(image.naturalWidth * scale));
    let height = Math.max(1, Math.round(image.naturalHeight * scale));
    let quality = 0.9;

    for (let attempt = 0; attempt < 12; attempt += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("No se pudo preparar la imagen para el sitio.");
      context.drawImage(image, 0, 0, width, height);

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality));
      if (!blob) throw new Error("No se pudo comprimir la imagen seleccionada.");
      if (blob.size <= maxOutputBytes) return await blobToDataUrl(blob);

      if (quality > 0.55) {
        quality -= 0.1;
      } else {
        width = Math.max(1, Math.floor(width * 0.8));
        height = Math.max(1, Math.floor(height * 0.8));
        quality = 0.85;
      }
    }

    throw new Error("No se pudo reducir la imagen lo suficiente. Prueba con un archivo más pequeño.");
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

const FOOTER_EDITOR_GROUPS = [
  {
    title: "Descripción de la marca",
    fields: [
      { key: "company_description", label: "Descripción", multiline: true },
    ],
  },
  {
    title: "Enlaces de viajes",
    fields: [
      { key: "travel_heading", label: "Título de sección" },
      { key: "fleet_link_label", label: "Texto: flota" },
      { key: "schedules_link_label", label: "Texto: horarios" },
      { key: "bookings_link_label", label: "Texto: reservas" },
      { key: "account_link_label", label: "Texto: mi cuenta" },
    ],
  },
  {
    title: "Contacto",
    fields: [
      { key: "contact_heading", label: "Título de sección" },
      { key: "contact_address", label: "Dirección" },
      { key: "contact_phone", label: "Teléfono" },
      { key: "contact_email", label: "Correo" },
    ],
  },
  {
    title: "Seguridad y pie legal",
    fields: [
      { key: "security_heading", label: "Título de sección" },
      { key: "security_description", label: "Descripción de seguridad y pagos", multiline: true },
      { key: "security_badge", label: "Texto de insignia" },
      { key: "copyright_text", label: "Derechos de autor" },
      { key: "service_status_text", label: "Texto de atención" },
    ],
  },
];

const FOOTER_FIELD_LIMITS = {
  brand_name: 120,
  company_description: 400,
  travel_heading: 80,
  fleet_link_label: 80,
  schedules_link_label: 80,
  bookings_link_label: 80,
  account_link_label: 80,
  contact_heading: 80,
  contact_address: 180,
  contact_phone: 40,
  contact_email: 180,
  security_heading: 80,
  security_description: 500,
  security_badge: 80,
  copyright_text: 180,
  service_status_text: 120,
  home_fleet_eyebrow: 80,
  home_fleet_title: 100,
  home_fleet_description: 240,
  home_fleet_link_label: 80,
  home_fleet_bus_alt: 240,
  home_fleet_bus_title: 120,
  home_fleet_bus_caption: 300,
  home_fleet_interior_alt: 240,
  home_fleet_interior_title: 120,
  home_fleet_interior_caption: 300,
};

export default function AdminPage() {
  const { user } = useAuth();
  const { notify } = useToast();

  const [tab, setTab] = useState("overview");
  const [summary, setSummary] = useState(null);
  const [buses, setBuses] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [payments, setPayments] = useState([]);
  const [passengers, setPassengers] = useState([]);
  const [users, setUsers] = useState([]);
  const [footerContent, setFooterContent] = useState(DEFAULT_FOOTER_CONTENT);
  const [savingFooter, setSavingFooter] = useState(false);
  const [seat3dEnabled, setSeat3dEnabled] = useState(null);
  const [savingSeatDisplay, setSavingSeatDisplay] = useState(false);
  const [confirmClearSummary, setConfirmClearSummary] = useState(false);
  const [clearingSummary, setClearingSummary] = useState(false);

  // Seat control modal state
  const [seatSched, setSeatSched] = useState(null);
  const [numberBus, setNumberBus] = useState(null);

  // Forms
  const [busForm, setBusForm] = useState(EMPTY_BUS_FORM);
  const [editingBusId, setEditingBusId] = useState(null);
  const [routeForm, setRouteForm] = useState(EMPTY_ROUTE_FORM);
  const [editingRouteId, setEditingRouteId] = useState(null);
  const [schedForm, setSchedForm] = useState(EMPTY_SCHEDULE_FORM);
  const [editingScheduleId, setEditingScheduleId] = useState(null);

  const loadAll = async () => {
    try {
      const [dash, b, r, s, bk, pay, pass, usr] = await Promise.all([
        api.adminDashboard(),
        api.getBuses(),
        api.getRoutes(true),
        api.getSchedules({ all: 1 }),
        api.adminBookings(),
        api.adminPayments(),
        api.adminPassengers(),
        api.adminUsers(),
      ]);
      setSummary(dash.summary);
      setBuses(b.buses || []);
      setRoutes(r.routes || []);
      setSchedules(s.schedules || []);
      setBookings(bk.bookings || []);
      setPayments(pay.payments || []);
      setPassengers(pass.passengers || []);
      setUsers(usr.users || []);
    } catch (err) {
      notify(err.message, "error");
    }
  };

  useEffect(() => {
    if (user?.role === "admin") {
      loadAll();
      api.getSeatDisplay().then(r => setSeat3dEnabled(r.seat_3d_enabled))
        .catch(err => notify(err.message, "error"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const toggleSeatDisplay = async () => {
    if (seat3dEnabled === null || savingSeatDisplay) return;
    setSavingSeatDisplay(true);
    try {
      const result = await api.adminSetSeatDisplay(!seat3dEnabled);
      setSeat3dEnabled(result.seat_3d_enabled);
      notify(result.seat_3d_enabled ? "Visor 3D activado." : "Visor 3D desactivado. Se mostrará el plano.", "success");
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSavingSeatDisplay(false);
    }
  };

  useEffect(() => {
    if (user?.role !== "admin" || tab !== "footer") return;
    api.adminGetFooterContent()
      .then((response) => {
        if (response.footer) {
          setFooterContent({ ...DEFAULT_FOOTER_CONTENT, ...response.footer });
        }
      })
      .catch((error) => notify(`No se pudo cargar el contenido del sitio: ${error.message}`, "error"));
    // Load only when the administrator opens this editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, user]);

  if (!user || user.role !== "admin") {
    return (
      <div className="container page-top" style={{ textAlign: "center", paddingTop: 150 }}>
        <h1 className="section-title">Panel Administrativo Protegido</h1>
        <p className="section-subtitle" style={{ margin: "12px auto 24px" }}>
          Inicia sesión con una cuenta de administrador para gestionar flota, rutas, pagos, asientos y reportes.
        </p>
        <Link to="/auth" className="btn btn-primary">
          Ir a Iniciar Sesión
        </Link>
      </div>
    );
  }

  const handleSubmitBus = async (e) => {
    e.preventDefault();
    if (Number(busForm.capacity) < 1) {
      notify("Agrega al menos un asiento al autobús.", "error");
      return;
    }
    const payload = {
      ...busForm,
      capacity: Number(busForm.capacity),
      vip_seat_count: Number(busForm.vip_seat_count),
      glb_url: busForm.glb_url.trim() || null,
    };
    try {
      if (editingBusId) {
        await api.adminUpdateBus(editingBusId, payload);
        if (numberBus?.id === editingBusId) setNumberBus(null);
        notify("Autobús actualizado correctamente.", "success");
      } else {
        await api.adminCreateBus(payload);
        notify("Autobús registrado correctamente.", "success");
      }
      setBusForm(EMPTY_BUS_FORM);
      setEditingBusId(null);
      loadAll();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const applyStandardNumbering = async (bus) => {
    try {
      await api.adminStandardNumbering(bus.id);
      notify("Numeración estándar aplicada.", "success");
      loadAll();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const revealForm = (id) => {
    window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 60);
  };

  const startEditBus = (bus) => {
    revealForm("bus-form-panel");
    setEditingBusId(bus.id);
    setBusForm({
      name: bus.name || "",
      plate: bus.plate || "",
      model_key: bus.model_key || "imperio",
      brand_model: bus.brand_model || "",
      service_class: bus.service_class || "",
      capacity: bus.capacity || 32,
      vip_seat_count: bus.vip_seat_count ?? Math.min(12, bus.capacity || 32),
      color_hex: bus.color_hex || "#0ea5e9",
      glb_url: bus.glb_url || "",
      amenities: Array.isArray(bus.amenities) ? bus.amenities.join(", ") : (bus.amenities || ""),
      status: bus.status || "active",
    });
  };

  const cancelEditBus = () => {
    setEditingBusId(null);
    setBusForm(EMPTY_BUS_FORM);
  };

  const handleDeleteBus = async (bus) => {
    if (!window.confirm(`¿Eliminar el autobús ${bus.name} (${bus.plate})? Esta acción no se puede deshacer.`)) return;
    try {
      await api.adminDeleteBus(bus.id);
      notify("Autobús eliminado.", "success");
      if (editingBusId === bus.id) cancelEditBus();
      loadAll();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleSubmitRoute = async (e) => {
    e.preventDefault();
    const payload = {
      ...routeForm,
      origin: routeForm.origin.trim(),
      destination: routeForm.destination.trim(),
      description: (routeForm.description || "").trim(),
      distance_km: Number(routeForm.distance_km),
      duration_hours: Number(routeForm.duration_hours),
      base_price: Number(routeForm.base_price),
      is_active: Boolean(routeForm.is_active),
    };
    try {
      if (editingRouteId) {
        await api.adminUpdateRoute(editingRouteId, payload);
        notify("Ruta y precios actualizados correctamente.", "success");
      } else {
        await api.adminCreateRoute(payload);
        notify("Ruta creada correctamente.", "success");
      }
      setRouteForm(EMPTY_ROUTE_FORM);
      setEditingRouteId(null);
      loadAll();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleDeleteRoute = async (route) => {
    const scheduleCount = route.schedules_count ?? schedules.filter((s) => s.route_id === route.id).length;
    const extra = scheduleCount > 0
      ? ` También se eliminarán sus ${scheduleCount} horario(s) asociados; si alguno tiene reservas activas, no se podrá borrar.`
      : "";
    if (!window.confirm(`¿Borrar la ruta ${route.origin} → ${route.destination}?${extra} Esta acción no se puede deshacer.`)) return;
    try {
      const response = await api.adminDeleteRoute(route.id);
      notify(response.message || "Ruta eliminada.", "success");
      if (editingRouteId === route.id) cancelEditRoute();
      const removedIds = new Set(schedules.filter((s) => s.route_id === route.id).map((s) => s.id));
      if (seatSched && removedIds.has(seatSched.id)) setSeatSched(null);
      if (editingScheduleId && removedIds.has(editingScheduleId)) cancelEditSchedule();
      loadAll();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const startEditRoute = (route) => {
    revealForm("route-form-panel");
    setEditingRouteId(route.id);
    setRouteForm({
      origin: route.origin || "",
      destination: route.destination || "",
      distance_km: route.distance_km ?? 250,
      duration_hours: route.duration_hours ?? 4.5,
      base_price: route.base_price ?? 85,
      description: route.description || "",
      is_active: route.is_active !== false,
    });
  };

  const cancelEditRoute = () => {
    setEditingRouteId(null);
    setRouteForm(EMPTY_ROUTE_FORM);
  };

  const handleSubmitSchedule = async (e) => {
    e.preventDefault();
    const payload = {
      ...schedForm,
      route_id: Number(schedForm.route_id),
      bus_id: Number(schedForm.bus_id),
      price: Number(schedForm.price_second_floor),
      price_first_floor: Number(schedForm.price_first_floor),
      price_second_floor: Number(schedForm.price_second_floor),
    };
    try {
      if (editingScheduleId) {
        await api.adminUpdateSchedule(editingScheduleId, payload);
        notify("Horario actualizado correctamente.", "success");
        if (seatSched?.id === editingScheduleId) {
          const refreshed = await api.getSchedule(editingScheduleId);
          setSeatSched(refreshed.schedule);
        }
      } else {
        await api.adminCreateSchedule(payload);
        notify("Horario programado correctamente.", "success");
      }
      setSchedForm({ ...EMPTY_SCHEDULE_FORM, departure_date: peruToday() });
      setEditingScheduleId(null);
      loadAll();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleDeleteSchedule = async (sched) => {
    if (!window.confirm(
      `¿Borrar el horario ${sched.origin} → ${sched.destination} del ${sched.departure_date} ${sched.departure_time}? Esta acción no se puede deshacer.`
    )) return;
    try {
      const response = await api.adminDeleteSchedule(sched.id);
      notify(response.message || "Horario eliminado.", "success");
      if (editingScheduleId === sched.id) cancelEditSchedule();
      if (seatSched?.id === sched.id) setSeatSched(null);
      loadAll();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const startEditSchedule = (sched) => {
    revealForm("schedule-form-panel");
    setEditingScheduleId(sched.id);
    setSchedForm({
      route_id: String(sched.route_id),
      bus_id: String(sched.bus_id),
      departure_date: sched.departure_date || "",
      departure_time: sched.departure_time || "",
      arrival_time: sched.arrival_time || "",
      platform: sched.platform || "Andén 1",
      price: sched.price,
      price_first_floor: sched.price_first_floor ?? sched.price,
      price_second_floor: sched.price_second_floor ?? sched.price,
      status: sched.status || "scheduled",
    });
  };

  const cancelEditSchedule = () => {
    setEditingScheduleId(null);
    setSchedForm({ ...EMPTY_SCHEDULE_FORM, departure_date: peruToday() });
  };

  const openSeatControl = async (schedId) => {
    try {
      const res = await api.getSchedule(schedId);
      setSeatSched(res.schedule);
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const toggleBlockedSeat = async (seatNum) => {
    if (!seatSched) return;
    if (seatSched.occupied_seats?.includes(seatNum)) {
      notify(`El asiento #${seatNum} tiene una reserva activa. Cancela la reserva primero.`, "error");
      return;
    }
    const current = new Set(seatSched.blocked_seats || []);
    if (current.has(seatNum)) current.delete(seatNum);
    else current.add(seatNum);
    const nextList = Array.from(current).sort((a, b) => a - b);
    try {
      const res = await api.adminUpdateSchedule(seatSched.id, { blocked_seats: nextList });
      setSeatSched(res.schedule);
      notify(`Asiento #${seatNum} ${current.has(seatNum) ? "bloqueado" : "habilitado"}.`, "success");
      loadAll();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleReleaseBlockedSeats = async () => {
    if (!seatSched) return;
    try {
      const res = await api.adminUpdateSchedule(seatSched.id, { blocked_seats: [] });
      setSeatSched(res.schedule);
      notify("Asientos bloqueados liberados.", "success");
      loadAll();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleClearSummary = async () => {
    setClearingSummary(true);
    try {
      const response = await api.adminClearSummary();
      notify(response.message || "Resumen borrado.", "success");
      setConfirmClearSummary(false);
      await loadAll();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setClearingSummary(false);
    }
  };

  const handleVerifyPayment = async (paymentId, decision) => {
    try {
      await api.adminVerifyPayment(paymentId, {
        decision,
        note: decision === "approve" ? "Verificado y confirmado por administración." : "Operación no encontrada / rechazada.",
      });
      notify(`Pago ${decision === "approve" ? "aprobado" : "rechazado"} correctamente.`, "success");
      loadAll();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleAdminCancelBooking = async (booking) => {
    if (!window.confirm(`¿Cancelar la reserva ${booking.code} de ${booking.contact_email}? Los asientos quedarán libres.`)) return;
    try {
      const response = await api.cancelBooking(booking.id);
      notify(response.message || "Reserva cancelada.", "success");
      loadAll();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleDeleteUser = async (u) => {
    if (u.id === user?.id) {
      notify("No puedes eliminar tu propia cuenta.", "error");
      return;
    }
    if (!window.confirm(`¿Eliminar al usuario ${u.full_name} (${u.email})? Esta acción no se puede deshacer.`)) return;
    try {
      await api.adminDeleteUser(u.id);
      notify("Usuario eliminado.", "success");
      loadAll();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleToggleUserActive = async (u) => {
    try {
      await api.adminUpdateUser(u.id, { is_active: !u.is_active });
      notify(`Usuario ${u.is_active ? "desactivado" : "activado"}.`, "success");
      loadAll();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleToggleUserRole = async (u) => {
    const nextRole = u.role === "admin" ? "user" : "admin";
    try {
      await api.adminUpdateUser(u.id, { role: nextRole });
      notify(`Rol actualizado a ${nextRole}.`, "success");
      loadAll();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleSaveFooter = async (event) => {
    event.preventDefault();
    if (!String(footerContent.brand_name || "").trim()) {
      notify("El nombre del sitio web no puede quedar vacío.", "error");
      return;
    }
    setSavingFooter(true);
    try {
      const response = await api.adminUpdateFooterContent(footerContent);
      const savedContent = { ...DEFAULT_FOOTER_CONTENT, ...response.footer };
      setFooterContent(savedContent);
      window.dispatchEvent(new CustomEvent(FOOTER_CONTENT_UPDATED_EVENT, { detail: savedContent }));
      notify("Contenido del sitio actualizado.", "success");
    } catch (error) {
      notify(`No se pudo guardar el contenido del sitio: ${error.message}`, "error");
    } finally {
      setSavingFooter(false);
    }
  };

  const handleFooterImageUpload = async (imageKey, event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (imageKey === "brand_logo_image") {
      if ((file.type && !file.type.startsWith("image/")) || file.size > MAX_LOGO_UPLOAD_BYTES) {
        notify("Selecciona una imagen de hasta 20 MB.", "error");
        return;
      }
      try {
        const normalizedImage = await normalizeSiteImage(file);
        setFooterContent((current) => ({ ...current, [imageKey]: normalizedImage }));
      } catch (error) {
        notify(`No se pudo adaptar el logo: ${error.message}`, "error");
      }
      return;
    }

    if (imageKey === "home_fleet_bus_image" || imageKey === "home_fleet_interior_image") {
      if ((file.type && !file.type.startsWith("image/")) || file.size > MAX_LOGO_UPLOAD_BYTES) {
        notify("Selecciona una imagen que el navegador pueda abrir y que no supere 20 MB.", "error");
        return;
      }
      try {
        const normalizedImage = await normalizeSiteImage(file, {
          maxOutputBytes: MAX_FLEET_PHOTO_OUTPUT_BYTES,
          maxDimension: 1800,
        });
        const visibilityKey = imageKey.replace("_image", "_image_visible");
        setFooterContent((current) => ({
          ...current,
          [imageKey]: normalizedImage,
          [visibilityKey]: true,
        }));
      } catch (error) {
        notify(`No se pudo adaptar la imagen: ${error.message}`, "error");
      }
      return;
    }

    if (!["image/bmp", "image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 256 * 1024) {
      notify("Para los QR de pago, usa BMP, PNG, JPEG o WebP de hasta 256 KB.", "error");
      return;
    }
    try {
      const qrImage = await blobToDataUrl(file);
      setFooterContent((current) => ({ ...current, [imageKey]: qrImage }));
    } catch (error) {
      notify(`No se pudo leer el QR: ${error.message}`, "error");
    }
  };

  const tabs = [
    { id: "overview", label: "Resumen", icon: BarChart3 },
    { id: "buses", label: "Autobuses", icon: Bus },
    { id: "routes", label: "Rutas y Precios", icon: MapPin },
    { id: "schedules", label: "Horarios & Asientos", icon: CalendarClock },
    { id: "payments", label: "Pagos Yape/Plin", icon: CreditCard },
    { id: "bookings", label: "Reservas", icon: Ticket },
    { id: "passengers", label: "Pasajeros", icon: Users },
    { id: "users", label: "Usuarios", icon: ShieldCheck },
    { id: "footer", label: "Contenido del sitio", icon: FileText },
  ];

  return (
    <div className="container page-top">
      <div className="section-header" style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "end" }}>
        <div>
          <span className="section-eyebrow">
            <ShieldCheck size={14} /> Centro de Control Ejecutivo
          </span>
          <h1 className="section-title" style={{ marginTop: 10 }}>
            Panel Administrativo
          </h1>
          <p className="section-subtitle">
            Gestión de flota, rutas, precios, horarios, asientos, pagos, usuarios y reportes exportables.
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link to="/perfil#cambiar-contrasena" className="btn btn-ghost">
            <KeyRound size={16} /> Cambiar mi contraseña
          </Link>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => api.downloadAdminPdf().catch((e) => notify(e.message, "error"))}
          >
            <FileText size={16} color="#f43f5e" /> Reporte PDF
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => api.downloadAdminExcel().catch((e) => notify(e.message, "error"))}
          >
            <FileSpreadsheet size={16} /> Reporte Excel (.xlsx)
          </button>
        </div>
      </div>

      <div className="tabs-bar">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} type="button" className={`tab-btn ${tab === t.id ? "active" : ""}`} onClick={() => setTab(t.id)}>
              <Icon size={15} /> {t.label}
            </button>
          );
        })}
      </div>

      {/* OVERVIEW & CHARTS */}
      {tab === "overview" && summary && (
        <div>
          <div
            className="glass-panel"
            style={{
              padding: "16px 20px",
              marginBottom: 18,
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div>
              <h3 className="font-display" style={{ margin: 0, fontSize: "1rem" }}>Resumen de ventas y reservas</h3>
              <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "var(--silver-muted)" }}>
                Las cifras y gráficos se calculan con las reservas y pagos registrados.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => setConfirmClearSummary(true)}
              disabled={clearingSummary || confirmClearSummary}
            >
              <Trash2 size={15} /> Borrar resumen
            </button>
          </div>

          {confirmClearSummary && (
            <div
              className="glass-panel"
              style={{ padding: "18px 20px", marginBottom: 22, border: "1px solid var(--neon-blue)" }}
              role="alertdialog"
              aria-label="Confirmar borrado del resumen"
            >
              <h4 className="font-display" style={{ margin: "0 0 8px", fontSize: "0.98rem" }}>
                ¿Borrar todo el resumen?
              </h4>
              <p style={{ margin: "0 0 14px", fontSize: "0.88rem", lineHeight: 1.55, color: "var(--silver-muted)" }}>
                Se eliminarán <strong>todas las reservas ({summary.bookings_total})</strong>, sus asientos, los pagos
                (incluidos los que están por verificar) y el historial de actividad. Los ingresos y gráficos quedarán en cero.
                No se puede deshacer. Se conservan autobuses, rutas, horarios, usuarios y contenido del sitio.
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={handleClearSummary}
                  disabled={clearingSummary}
                >
                  <Trash2 size={15} /> {clearingSummary ? "Borrando…" : "Sí, borrar todo el resumen"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setConfirmClearSummary(false)}
                  disabled={clearingSummary}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          <div className="grid-4" style={{ marginBottom: 24 }}>
            <article className="panel" style={{ padding: 20 }}>
              <div style={{ fontSize: "0.75rem", color: "var(--silver-muted)" }}>INGRESOS HOY</div>
              <div className="font-display" style={{ fontSize: "1.6rem", fontWeight: 800, color: "#38bdf8", marginTop: 6 }}>
                S/ {summary.revenue_daily.toFixed(2)}
              </div>
              <div style={{ fontSize: "0.78rem", color: "#94a3b8", marginTop: 4 }}>Últimas 24 horas</div>
            </article>
            <article className="panel" style={{ padding: 20 }}>
              <div style={{ fontSize: "0.75rem", color: "var(--silver-muted)" }}>INGRESOS 7 DÍAS</div>
              <div className="font-display" style={{ fontSize: "1.6rem", fontWeight: 800, color: "#6ee7b7", marginTop: 6 }}>
                S/ {summary.revenue_weekly.toFixed(2)}
              </div>
              <div style={{ fontSize: "0.78rem", color: "#94a3b8", marginTop: 4 }}>Ventas semanales</div>
            </article>
            <article className="panel" style={{ padding: 20 }}>
              <div style={{ fontSize: "0.75rem", color: "var(--silver-muted)" }}>INGRESOS 30 DÍAS</div>
              <div className="font-display" style={{ fontSize: "1.6rem", fontWeight: 800, color: "#fff", marginTop: 6 }}>
                S/ {summary.revenue_monthly.toFixed(2)}
              </div>
              <div style={{ fontSize: "0.78rem", color: "#94a3b8", marginTop: 4 }}>Total: S/ {summary.revenue_total.toFixed(2)}</div>
            </article>
            <article className="panel" style={{ padding: 20 }}>
              <div style={{ fontSize: "0.75rem", color: "var(--silver-muted)" }}>PAGOS POR VERIFICAR</div>
              <div className="font-display" style={{ fontSize: "1.6rem", fontWeight: 800, color: "#fcd34d", marginTop: 6 }}>
                {summary.payments_awaiting}
              </div>
              <div style={{ fontSize: "0.78rem", color: "#94a3b8", marginTop: 4 }}>Reservas totales: {summary.bookings_total}</div>
            </article>
          </div>

          <div className="grid-2" style={{ marginBottom: 24 }}>
            <div className="glass-panel" style={{ padding: 22 }}>
              <h3 className="font-display" style={{ margin: "0 0 14px", fontSize: "1rem" }}>
                Ventas Últimos 7 Días (PEN)
              </h3>
              <div style={{ width: "100%", height: 260 }}>
                <ResponsiveContainer>
                  <AreaChart data={summary.daily_series}>
                    <defs>
                      <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.6} />
                        <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                    <XAxis dataKey="label" stroke="#94a3b8" />
                    <YAxis stroke="#94a3b8" />
                    <Tooltip
                      contentStyle={{ background: "#071024", border: "1px solid #38bdf8", borderRadius: 10, color: "#fff" }}
                    />
                    <Area type="monotone" dataKey="revenue" stroke="#38bdf8" strokeWidth={2.5} fill="url(#revGrad)" name="Ingresos S/" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="glass-panel" style={{ padding: 22 }}>
              <h3 className="font-display" style={{ margin: "0 0 14px", fontSize: "1rem" }}>
                Indicadores de rutas
              </h3>
              <div className="admin-route-list">
                {(summary.route_stats || []).map((route) => (
                  <div className="admin-route-row" key={route.route}>
                    <span>{route.route}</span>
                    <strong>S/ {Number(route.revenue).toFixed(2)}</strong>
                  </div>
                ))}
                {(summary.route_stats || []).length === 0 && <p className="empty-state">Aún no hay ingresos por ruta.</p>}
              </div>
            </div>
          </div>

          <div className="glass-panel" style={{ padding: 22 }}>
            <h3 className="font-display" style={{ margin: "0 0 14px", fontSize: "1rem" }}>
              Ingresos por Ruta
            </h3>
            <div style={{ width: "100%", height: 260 }}>
              <ResponsiveContainer>
                <BarChart data={summary.route_stats}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                  <XAxis dataKey="route" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" />
                  <Tooltip contentStyle={{ background: "#071024", border: "1px solid #38bdf8", borderRadius: 10 }} />
                  <Bar dataKey="revenue" fill="#0ea5e9" radius={[8, 8, 0, 0]} name="Ingresos S/" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* BUSES CRUD */}
      {tab === "buses" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>

          <div className="glass-panel" style={{ padding: 22, display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
            <div>
              <h3 className="font-display" style={{ margin: "0 0 5px", fontSize: "1rem" }}>Visor de asientos 3D</h3>
              <p style={{ margin: 0, fontSize: ".9rem" }}>Se aplica a todas las reservas. Al apagarlo, los clientes seleccionan asientos en el plano.</p>
            </div>
            <button type="button" role="switch" aria-checked={seat3dEnabled === true}
              disabled={seat3dEnabled === null || savingSeatDisplay}
              className={seat3dEnabled ? "btn btn-primary" : "btn btn-ghost"} onClick={toggleSeatDisplay}>
              {seat3dEnabled === null ? "Cargando…" : seat3dEnabled ? "3D encendido · Apagar" : "3D apagado · Encender"}
            </button>
          </div>

          <div className="glass-panel" style={{ padding: 22 }}>
            <h3 className="font-display" style={{ margin: "0 0 14px", fontSize: "1rem" }}>Flota Registrada ({buses.length})</h3>
            <div className="table-wrap">
              <table className="data-table" style={{ minWidth: 640 }}>
                <thead>
                  <tr><th>Unidad</th><th>Placa</th><th>Modelo</th><th>Asientos</th><th>Estado</th><th>Acciones</th></tr>
                </thead>
                <tbody>
                  {buses.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <strong>{b.name}</strong>
                        <br /><span style={{ fontSize: "0.75rem", color: "#94a3b8" }}>{b.service_class}</span>
                      </td>
                      <td>{b.plate}</td>
                      <td>
                        <span className="badge badge-blue">{b.model_key}</span>
                        <br /><span style={{ fontSize: "0.75rem", color: "#94a3b8" }}>{b.brand_model}</span>
                      </td>
                      <td>{b.capacity}</td>
                      <td>
                        <span className={`badge ${BUS_STATUS_BADGES[b.status] || "badge-blue"}`}>
                          {BUS_STATUS_LABELS[b.status] || b.status}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEditBus(b)}>
                            <Pencil size={14} /> Editar
                          </button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNumberBus(b); revealForm("seat-number-editor"); }}>
                            <Grid3x3 size={14} /> Editar números de asientos
                          </button>
                          {b.numbering_pending && (
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => applyStandardNumbering(b)}>
                              Aplicar numeración 48 + 12
                            </button>
                          )}
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteBus(b)} aria-label={`Eliminar ${b.name}`}>
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {numberBus && <SeatNumberEditor key={numberBus.id} bus={numberBus} notify={notify}
            onClose={() => setNumberBus(null)} onSaved={bus => { setNumberBus(bus); loadAll(); }} />}
          <form id="bus-form-panel" className="glass-panel" style={{ padding: 22, maxWidth: 920 }} onSubmit={handleSubmitBus}>
            <h3 className="font-display" style={{ margin: "0 0 14px", fontSize: "1rem", display: "flex", alignItems: "center", gap: 8 }}>
              {editingBusId ? <Pencil size={16} /> : <Plus size={16} />}
              {editingBusId ? `Editar Autobús #${editingBusId}` : "Registrar Autobús"}
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="grid-2" style={{ gap: 10 }}>
                <div className="field">
                  <label htmlFor="bus-name">Nombre</label>
                  <input id="bus-name" className="input" required minLength={2} maxLength={120} value={busForm.name} onChange={(e) => setBusForm({ ...busForm, name: e.target.value })} placeholder="Galaxia VIP 04" />
                </div>
                <div className="field">
                  <label htmlFor="bus-plate">Placa</label>
                  <input id="bus-plate" className="input" required minLength={4} maxLength={20} value={busForm.plate} onChange={(e) => setBusForm({ ...busForm, plate: e.target.value })} placeholder="LMB-804" />
                </div>
              </div>
              <div className="grid-2" style={{ gap: 10 }}>
                <div className="field">
                  <label htmlFor="bus-model">Configuración de carrocería</label>
                  <select id="bus-model" className="select" value={busForm.model_key} onChange={(e) => setBusForm({ ...busForm, model_key: e.target.value })}>
                    <option value="imperio">Doble piso</option>
                    <option value="andes">Un piso</option>
                    <option value="quantum">Ejecutivo</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="bus-vip-count">Primer piso · asientos VIP</label>
                  <input id="bus-vip-count" type="number" className="input" min={0} step={1} required value={busForm.vip_seat_count}
                    onChange={e => {
                      const vip = e.target.value;
                      setBusForm(f => ({ ...f, vip_seat_count: vip, capacity: Number(f.capacity) - Number(f.vip_seat_count) + Number(vip) }));
                    }} />
                  <label htmlFor="bus-standard-count">Segundo piso · asientos reclinables</label>
                  <input id="bus-standard-count" type="number" className="input" min={0} step={1} required
                    value={Math.max(0, Number(busForm.capacity) - Number(busForm.vip_seat_count))}
                    onChange={e => {
                      const standard = Number(e.target.value);
                      setBusForm(f => ({ ...f, capacity: Number(f.vip_seat_count) + standard }));
                    }} />
                  <small>Total de asientos: {busForm.capacity}. La distribución se ajusta automáticamente.</small>
                </div>
              </div>
              <div className="grid-2" style={{ gap: 10 }}>
                <div className="field">
                  <label htmlFor="bus-brand">Marca / Modelo Comercial</label>
                  <input id="bus-brand" className="input" required minLength={2} maxLength={120} value={busForm.brand_model} onChange={(e) => setBusForm({ ...busForm, brand_model: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="bus-service">Clase de servicio</label>
                  <input id="bus-service" className="input" maxLength={60} value={busForm.service_class} onChange={(e) => setBusForm({ ...busForm, service_class: e.target.value })} placeholder="Suite VIP 180°" />
                </div>
              </div>
              <div className="grid-2" style={{ gap: 10 }}>
                <div className="field">
                  <label htmlFor="bus-color">Color Carrocería</label>
                  <input id="bus-color" type="color" className="input" style={{ height: 42, padding: 4 }} value={busForm.color_hex} onChange={(e) => setBusForm({ ...busForm, color_hex: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="bus-status">Estado</label>
                  <select id="bus-status" className="select" value={busForm.status} onChange={(e) => setBusForm({ ...busForm, status: e.target.value })}>
                    <option value="active">Activo</option>
                    <option value="maintenance">En mantenimiento</option>
                    <option value="retired">Retirado</option>
                  </select>
                </div>
              </div>
              <div className="field">
                <label htmlFor="bus-amenities">Comodidades (separadas por coma)</label>
                <input id="bus-amenities" className="input" maxLength={500} value={busForm.amenities} onChange={(e) => setBusForm({ ...busForm, amenities: e.target.value })} placeholder="Wi-Fi Starlink, Asientos 180°, USB-C" />
              </div>
              <div className="field">
                <label htmlFor="bus-glb">Ruta del modelo GLB/GLTF (opcional)</label>
                <input id="bus-glb" className="input" maxLength={255} value={busForm.glb_url} onChange={(e) => setBusForm({ ...busForm, glb_url: e.target.value })} placeholder="/models/mi-bus.glb" />
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                <button type="submit" className="btn btn-primary">
                  <Check size={16} /> {editingBusId ? "Guardar cambios" : "Registrar Autobús"}
                </button>
                {editingBusId && (
                  <button type="button" className="btn btn-ghost" onClick={cancelEditBus}>
                    <X size={16} /> Cancelar edición
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}
      {/* ROUTES CRUD */}
      {tab === "routes" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>

          <div className="glass-panel" style={{ padding: 22 }}>
            <h3 className="font-display" style={{ margin: "0 0 14px", fontSize: "1rem" }}>Rutas y Precios ({routes.length})</h3>
            <div className="table-wrap">
              <table className="data-table" style={{ minWidth: 600 }}>
                <thead><tr><th>Ruta</th><th>Km / h</th><th>Precio Base</th><th>Estado</th><th>Acciones</th></tr></thead>
                <tbody>
                  {routes.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.origin} → {r.destination}</strong>
                        {r.description && (
                          <>
                            <br /><span style={{ fontSize: "0.75rem", color: "#94a3b8" }}>{r.description}</span>
                          </>
                        )}
                      </td>
                      <td>{r.distance_km} km • {r.duration_hours}h</td>
                      <td><strong style={{ color: "var(--neon-blue)" }}>S/ {Number(r.base_price).toFixed(2)}</strong></td>
                      <td>
                        <span className={`badge ${r.is_active ? "badge-emerald" : "badge-rose"}`}>
                          {r.is_active ? "Activa" : "Inactiva"}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEditRoute(r)}>
                            <Pencil size={14} /> Editar
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDeleteRoute(r)}
                            aria-label={`Borrar ruta ${r.origin} a ${r.destination}`}
                          >
                            <Trash2 size={14} /> Borrar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form id="route-form-panel" className="glass-panel" style={{ padding: 22, maxWidth: 920 }} onSubmit={handleSubmitRoute}>
            <h3 className="font-display" style={{ margin: "0 0 14px", fontSize: "1rem", display: "flex", alignItems: "center", gap: 8 }}>
              {editingRouteId ? <Pencil size={16} /> : <Plus size={16} />}
              {editingRouteId ? `Editar Ruta #${editingRouteId}` : "Nueva Ruta / Destino"}
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="grid-2" style={{ gap: 10 }}>
                <div className="field"><label htmlFor="route-origin">Origen</label><input id="route-origin" className="input" required minLength={2} maxLength={100} value={routeForm.origin} onChange={(e) => setRouteForm({ ...routeForm, origin: e.target.value })} placeholder="Chiclayo" /></div>
                <div className="field"><label htmlFor="route-destination">Destino</label><input id="route-destination" className="input" required minLength={2} maxLength={100} value={routeForm.destination} onChange={(e) => setRouteForm({ ...routeForm, destination: e.target.value })} placeholder="Cusco" /></div>
              </div>
              <div className="grid-3" style={{ gap: 10 }}>
                <div className="field"><label htmlFor="route-km">Km</label><input id="route-km" type="number" min={10} max={5000} className="input" required value={routeForm.distance_km} onChange={(e) => setRouteForm({ ...routeForm, distance_km: e.target.value })} /></div>
                <div className="field"><label htmlFor="route-hours">Horas</label><input id="route-hours" type="number" step="any" min={0.3} max={72} className="input" required value={routeForm.duration_hours} onChange={(e) => setRouteForm({ ...routeForm, duration_hours: e.target.value })} /></div>
                <div className="field"><label htmlFor="route-price">Precio base S/</label><input id="route-price" type="number" step="0.5" min={0.5} max={10000} className="input" required value={routeForm.base_price} onChange={(e) => setRouteForm({ ...routeForm, base_price: e.target.value })} /></div>
              </div>
              <div className="field"><label htmlFor="route-description">Descripción</label><input id="route-description" className="input" maxLength={400} value={routeForm.description} onChange={(e) => setRouteForm({ ...routeForm, description: e.target.value })} /></div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.88rem", color: "var(--silver-muted)" }}>
                <input type="checkbox" checked={Boolean(routeForm.is_active)} onChange={(e) => setRouteForm({ ...routeForm, is_active: e.target.checked })} />
                Ruta activa (visible para los clientes)
              </label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                <button type="submit" className="btn btn-primary">
                  <Check size={16} /> {editingRouteId ? "Guardar cambios" : "Registrar Ruta"}
                </button>
                {editingRouteId && (
                  <button type="button" className="btn btn-ghost" onClick={cancelEditRoute}>
                    <X size={16} /> Cancelar edición
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}
      {/* SCHEDULES & SEAT CONTROL */}
      {tab === "schedules" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <form id="schedule-form-panel" className="glass-panel" style={{ padding: 22 }} onSubmit={handleSubmitSchedule}>
            <h3 className="font-display" style={{ margin: "0 0 14px", fontSize: "1rem", display: "flex", alignItems: "center", gap: 8 }}>
              {editingScheduleId ? <Pencil size={16} /> : <Plus size={16} />}
              {editingScheduleId ? `Editar Horario #${editingScheduleId}` : "Programar Nuevo Horario"}
            </h3>
            <div className="grid-4" style={{ gap: 12 }}>
              <div className="field">
                <label htmlFor="sched-route">Ruta</label>
                <select id="sched-route" className="select" required value={schedForm.route_id} onChange={(e) => setSchedForm({ ...schedForm, route_id: e.target.value })}>
                  <option value="">Selecciona ruta...</option>
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.origin} → {r.destination}{r.is_active === false ? " (inactiva)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="sched-bus">Autobús</label>
                <select id="sched-bus" className="select" required value={schedForm.bus_id} onChange={(e) => setSchedForm({ ...schedForm, bus_id: e.target.value })}>
                  <option value="">Selecciona bus...</option>
                  {buses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.plate}) · {b.capacity} asientos
                    </option>
                  ))}
                </select>
              </div>
              <div className="field"><label htmlFor="sched-date">Fecha</label><input id="sched-date" type="date" className="input" required value={schedForm.departure_date} onChange={(e) => setSchedForm({ ...schedForm, departure_date: e.target.value })} /></div>
              <div className="field">
                <label htmlFor="sched-status">Estado</label>
                <select id="sched-status" className="select" value={schedForm.status} onChange={(e) => setSchedForm({ ...schedForm, status: e.target.value })}>
                  <option value="scheduled">Programado</option>
                  <option value="boarding">Embarcando</option>
                  <option value="departed">En ruta</option>
                  <option value="completed">Completado</option>
                  <option value="cancelled">Cancelado</option>
                </select>
              </div>
              <div className="field"><label htmlFor="sched-price-first">Precio piso 1 · VIP (S/)</label><input id="sched-price-first" type="number" step="0.01" min="0.01" max={10000} className="input" required value={schedForm.price_first_floor} onChange={(e) => setSchedForm({ ...schedForm, price_first_floor: e.target.value })} /></div>
              <div className="field"><label htmlFor="sched-price-second">Precio piso 2 · Reclinable (S/)</label><input id="sched-price-second" type="number" step="0.01" min="0.01" max={10000} className="input" required value={schedForm.price_second_floor} onChange={(e) => setSchedForm({ ...schedForm, price_second_floor: e.target.value })} /></div>
              <div className="field"><label htmlFor="sched-departure">Salida</label><input id="sched-departure" type="time" className="input" required value={schedForm.departure_time} onChange={(e) => setSchedForm({ ...schedForm, departure_time: e.target.value })} /></div>
              <div className="field"><label htmlFor="sched-arrival">Llegada</label><input id="sched-arrival" type="time" className="input" required value={schedForm.arrival_time} onChange={(e) => setSchedForm({ ...schedForm, arrival_time: e.target.value })} /></div>
              <div className="field"><label htmlFor="sched-platform">Andén</label><input id="sched-platform" className="input" maxLength={20} value={schedForm.platform} onChange={(e) => setSchedForm({ ...schedForm, platform: e.target.value })} /></div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 14 }}>
              <button type="submit" className="btn btn-primary">
                <Check size={16} /> {editingScheduleId ? "Guardar cambios" : "Agregar Horario"}
              </button>
              {editingScheduleId && (
                <button type="button" className="btn btn-ghost" onClick={cancelEditSchedule}>
                  <X size={16} /> Cancelar edición
                </button>
              )}
            </div>
          </form>

          {seatSched && (
            <div className="glass-panel" style={{ padding: 22, borderColor: "var(--neon-blue)" }}>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
                <h3 className="font-display" style={{ margin: 0, fontSize: "1.05rem" }}>
                  Control de asientos — {seatSched.origin} → {seatSched.destination} ({seatSched.departure_date} {seatSched.departure_time})
                </h3>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {(seatSched.blocked_seats || []).length > 0 && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={handleReleaseBlockedSeats}>
                      Liberar bloqueados
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSeatSched(null)}>
                    <X size={15} /> Cerrar
                  </button>
                </div>
              </div>
              <p style={{ margin: "0 0 12px", fontSize: "0.84rem", color: "var(--silver-muted)" }}>
                Haz clic en un asiento disponible para bloquearlo o desbloquearlo. Los asientos ocupados tienen una reserva activa y se liberan cancelando la reserva.
              </p>
              <SeatMap
                capacity={seatSched.capacity}
                seatNumbers={seatSched.bus?.seat_numbers}
                vipSeatCount={seatSched.bus?.vip_seat_count}
                occupiedSeats={seatSched.occupied_seats || []}
                blockedSeats={seatSched.blocked_seats || []}
                selectedSeats={[]}
                onToggleSeat={toggleBlockedSeat}
                adminMode
              />
            </div>
          )}

          <div className="glass-panel" style={{ padding: 22 }}>
            <h3 className="font-display" style={{ margin: "0 0 14px", fontSize: "1rem" }}>Horarios programados ({schedules.length})</h3>
            <div className="table-wrap">
              <table className="data-table" style={{ minWidth: 900 }}>
                <thead>
                  <tr>
                    <th>Ruta</th><th>Fecha / Hora</th><th>Bus</th><th>Andén</th><th>Precio</th><th>Estado</th><th>Libres</th><th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {schedules.map((s) => (
                    <tr key={s.id}>
                      <td><strong>{s.origin} → {s.destination}</strong></td>
                      <td>
                        {s.departure_date}
                        <br /><span style={{ color: "#7dd3fc", fontSize: "0.8rem" }}>{s.departure_time} → {s.arrival_time}</span>
                      </td>
                      <td>{s.bus?.name}</td>
                      <td>{s.platform}</td>
                      <td>Piso 1 · S/ {Number(s.price_first_floor ?? s.price).toFixed(2)}<br />
                        Piso 2 · S/ {Number(s.price_second_floor ?? s.price).toFixed(2)}</td>
                      <td>
                        <span className={`badge ${SCHEDULE_STATUS_BADGES[s.status] || "badge-blue"}`}>
                          {SCHEDULE_STATUS_LABELS[s.status] || s.status}
                        </span>
                      </td>
                      <td>{s.available_count} / {s.capacity}</td>
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEditSchedule(s)}>
                            <Pencil size={14} /> Editar
                          </button>
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => openSeatControl(s.id)}>
                            <Grid3x3 size={14} /> Asientos
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDeleteSchedule(s)}
                            aria-label={`Borrar horario ${s.origin} a ${s.destination} del ${s.departure_date} ${s.departure_time}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* PAYMENTS VERIFICATION */}
      {tab === "payments" && (
        <div className="glass-panel" style={{ padding: 22 }}>
          <h3 className="font-display" style={{ margin: "0 0 14px", fontSize: "1rem" }}>
            Transacciones y Verificación Yape / Plin ({payments.length})
          </h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Reserva</th><th>Proveedor</th><th>Cód. Operación</th><th>Monto</th><th>Estado</th><th>Detalle</th><th>Acción</th></tr></thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.booking_code}</strong></td>
                    <td><span className="badge badge-blue">{p.provider.toUpperCase()}</span></td>
                    <td>{p.operation_code || "-"}</td>
                    <td><strong>S/ {p.amount.toFixed(2)}</strong></td>
                    <td>
                      <span className={`badge ${p.status === "paid" ? "badge-emerald" : p.status === "rejected" ? "badge-rose" : "badge-amber"}`}>
                        {p.status}
                      </span>
                    </td>
                    <td style={{ maxWidth: 220, fontSize: "0.78rem", color: "#94a3b8" }}>{p.status_detail}</td>
                    <td>
                      {p.status === "awaiting_verification" ? (
                        <div style={{ display: "flex", gap: 6 }}>
                          <button type="button" className="btn btn-emerald btn-sm" onClick={() => handleVerifyPayment(p.id, "approve")}>
                            <Check size={14} /> Aprobar
                          </button>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => handleVerifyPayment(p.id, "reject")}>
                            <X size={14} />
                          </button>
                        </div>
                      ) : (
                        <span style={{ fontSize: "0.78rem", color: "#64748b" }}>—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* BOOKINGS */}
      {tab === "bookings" && (
        <div className="glass-panel" style={{ padding: 22 }}>
          <h3 className="font-display" style={{ margin: "0 0 14px", fontSize: "1rem" }}>Gestión de Reservas ({bookings.length})</h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Código</th><th>Ruta</th><th>Viaje</th><th>Asientos</th><th>Contacto</th><th>Total</th><th>Estado</th><th>Acciones</th></tr></thead>
              <tbody>
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td><strong style={{ color: "var(--neon-blue)" }}>{b.code}</strong></td>
                    <td>{b.schedule?.origin} → {b.schedule?.destination}</td>
                    <td>{b.schedule?.departure_date} {b.schedule?.departure_time}</td>
                    <td>{b.seats.map((s) => `#${s.seat_number}`).join(", ")}</td>
                    <td style={{ fontSize: "0.8rem" }}>{b.contact_email}<br />{b.contact_phone}</td>
                    <td><strong>S/ {b.total_amount.toFixed(2)}</strong></td>
                    <td><span className={`badge ${b.status === "confirmed" ? "badge-emerald" : b.status === "cancelled" ? "badge-rose" : "badge-amber"}`}>{b.status}</span></td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => api.downloadReceipt(b.code).catch((e) => notify(e.message, "error"))}
                          title="Descargar comprobante PDF"
                          aria-label={`Descargar comprobante ${b.code}`}
                        >
                          <Download size={14} />
                        </button>
                        {b.status !== "cancelled" && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleAdminCancelBooking(b)}
                          >
                            <X size={14} /> Cancelar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PASSENGERS */}
      {tab === "passengers" && (
        <div className="glass-panel" style={{ padding: 22 }}>
          <h3 className="font-display" style={{ margin: "0 0 14px", fontSize: "1rem" }}>Lista de Pasajeros ({passengers.length})</h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Pasajero</th><th>Documento</th><th>Asiento</th><th>Reserva</th><th>Ruta</th><th>Fecha</th><th>Estado</th></tr></thead>
              <tbody>
                {passengers.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.passenger_name}</strong></td>
                    <td>
                      {p.passenger_dni ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span className="badge badge-blue">{docTypeShortLabel(p.passenger_doc_type)}</span>
                          {p.passenger_dni}
                        </span>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td>#{p.seat_number}</td>
                    <td>{p.booking_code}</td>
                    <td>{p.route}</td>
                    <td>{p.departure_date} {p.departure_time}</td>
                    <td><span className="badge badge-blue">{p.booking_status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* USERS */}
      {tab === "users" && (
        <div className="glass-panel" style={{ padding: 22 }}>
          <h3 className="font-display" style={{ margin: "0 0 14px", fontSize: "1rem" }}>Usuarios Registrados ({users.length})</h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Nombre</th><th>Email</th><th>Documento</th><th>Rol</th><th>Estado</th><th>Acciones</th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td><strong>{u.full_name}</strong></td>
                    <td>{u.email}</td>
                    <td>
                      {u.dni ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span className="badge badge-blue">{docTypeShortLabel(u.doc_type)}</span>
                          {u.dni}
                        </span>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td><span className={`badge ${u.role === "admin" ? "badge-blue" : "badge-emerald"}`}>{u.role}</span></td>
                    <td><span className={`badge ${u.is_active ? "badge-emerald" : "badge-rose"}`}>{u.is_active ? "Activo" : "Inactivo"}</span></td>
                    <td>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleToggleUserRole(u)}>
                          Rol: {u.role === "admin" ? "User" : "Admin"}
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleToggleUserActive(u)}>
                          {u.is_active ? "Desactivar" : "Activar"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleDeleteUser(u)}
                          disabled={u.id === user?.id}
                          title={u.id === user?.id ? "No puedes eliminar tu propia cuenta" : "Eliminar usuario"}
                          aria-label={`Eliminar usuario ${u.full_name}`}
                        >
                          <Trash2 size={14} /> Borrar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "footer" && (
        <form className="glass-panel footer-editor-form" onSubmit={handleSaveFooter}>
          <section className="footer-editor-group" style={{ marginBottom: 18 }}>
            <h3 className="font-display">Nombre del sitio web</h3>
            <p className="footer-editor-note">
              Edita el nombre que aparece en el encabezado, el pie de página, la portada y la pestaña del navegador. Se aplica al guardar los cambios del sitio.
            </p>
            <div className="footer-editor-fields">
              <div className="field footer-editor-field-wide">
                <label htmlFor="footer-brand_name">Nombre del sitio web</label>
                <input
                  id="footer-brand_name"
                  className="input"
                  maxLength={FOOTER_FIELD_LIMITS.brand_name}
                  required
                  value={footerContent.brand_name}
                  onChange={(event) => setFooterContent((current) => ({
                    ...current,
                    brand_name: event.target.value,
                  }))}
                />
              </div>
            </div>
            <p className="footer-editor-note" style={{ margin: "12px 0 0" }}>
              Pestaña del navegador: <strong>{buildSiteTitle(footerContent.brand_name)}</strong>
            </p>
          </section>

          <section className="footer-editor-group" style={{ marginBottom: 18 }}>
            <h3 className="font-display">Logo del encabezado</h3>
            <p className="footer-editor-note">
              Puedes añadir un logo junto al nombre del sitio. Se admiten imágenes de hasta 20 MB y se comprimen automáticamente.
            </p>
            <div className="footer-editor-image-row">
              {footerContent.brand_logo_image && (
                <img
                  src={footerContent.brand_logo_image}
                  alt="Vista previa del logo"
                  className="footer-editor-image-preview footer-editor-logo-preview"
                />
              )}
              <div className="footer-editor-upload">
                <label htmlFor="footer-brand-logo">Subir logo (se ajusta automáticamente; archivo de hasta 20 MB)</label>
                <input
                  id="footer-brand-logo"
                  type="file"
                  accept="image/*"
                  onChange={(event) => handleFooterImageUpload("brand_logo_image", event)}
                />
              </div>
              {footerContent.brand_logo_image && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setFooterContent((current) => ({ ...current, brand_logo_image: "" }))}
                >
                  Quitar logo
                </button>
              )}
            </div>
          </section>

          <section className="footer-editor-group" style={{ marginBottom: 18 }}>
            <h3 className="font-display">Sección “Nuestra flota” de inicio</h3>
            <p className="footer-editor-note">
              Edita los textos y fotografías que aparecen en la página de inicio. Las imágenes se adaptan automáticamente sin deformarse; puedes restaurar las fotografías originales.
            </p>
            <div className="footer-editor-fields">
              {[
                { key: "home_fleet_eyebrow", label: "Texto superior" },
                { key: "home_fleet_title", label: "Título" },
                { key: "home_fleet_description", label: "Descripción", multiline: true },
                { key: "home_fleet_link_label", label: "Texto del enlace a la flota" },
              ].map((field) => (
                <div className={`field ${field.multiline ? "footer-editor-field-wide" : ""}`} key={field.key}>
                  <label htmlFor={`footer-${field.key}`}>{field.label}</label>
                  {field.multiline ? (
                    <textarea
                      id={`footer-${field.key}`}
                      className="textarea"
                      rows={2}
                      maxLength={FOOTER_FIELD_LIMITS[field.key]}
                      required
                      value={footerContent[field.key]}
                      onChange={(event) => setFooterContent((current) => ({
                        ...current,
                        [field.key]: event.target.value,
                      }))}
                    />
                  ) : (
                    <input
                      id={`footer-${field.key}`}
                      className="input"
                      maxLength={FOOTER_FIELD_LIMITS[field.key]}
                      required
                      value={footerContent[field.key]}
                      onChange={(event) => setFooterContent((current) => ({
                        ...current,
                        [field.key]: event.target.value,
                      }))}
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="grid-2" style={{ marginTop: 18 }}>
              {[
                {
                  imageKey: "home_fleet_bus_image",
                  visibleKey: "home_fleet_bus_image_visible",
                  titleKey: "home_fleet_bus_title",
                  altKey: "home_fleet_bus_alt",
                  captionKey: "home_fleet_bus_caption",
                  title: "Fotografía del autobús",
                },
                {
                  imageKey: "home_fleet_interior_image",
                  visibleKey: "home_fleet_interior_image_visible",
                  titleKey: "home_fleet_interior_title",
                  altKey: "home_fleet_interior_alt",
                  captionKey: "home_fleet_interior_caption",
                  title: "Fotografía del interior",
                },
              ].map(({ imageKey, visibleKey, titleKey, altKey, captionKey, title }) => (
                <section className="footer-editor-group" key={imageKey}>
                  <h3 className="font-display">{title}</h3>
                  <div className="footer-editor-image-row">
                    {footerContent[visibleKey] !== false ? (
                      <img
                        src={footerContent[imageKey] || DEFAULT_FLEET_PHOTO_SOURCES[imageKey]}
                        alt={`Vista previa: ${footerContent[titleKey]}`}
                        className="footer-editor-image-preview footer-editor-fleet-preview"
                      />
                    ) : (
                      <div className="footer-editor-fleet-hidden">Imagen oculta en la página de inicio</div>
                    )}
                    <div className="footer-editor-upload">
                      <label htmlFor={`footer-${imageKey}`}>Subir imagen (hasta 20 MB)</label>
                      <input
                        id={`footer-${imageKey}`}
                        type="file"
                        accept="image/*"
                        onChange={(event) => handleFooterImageUpload(imageKey, event)}
                      />
                    </div>
                    {footerContent[visibleKey] !== false ? (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm footer-editor-image-action"
                        onClick={() => setFooterContent((current) => ({
                          ...current,
                          [imageKey]: "",
                          [visibleKey]: false,
                        }))}
                      >
                        <Trash2 size={14} /> Quitar imagen
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setFooterContent((current) => ({
                          ...current,
                          [imageKey]: "",
                          [visibleKey]: true,
                        }))}
                      >
                        Mostrar imagen original
                      </button>
                    )}
                    {footerContent[imageKey] && footerContent[visibleKey] !== false && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setFooterContent((current) => ({ ...current, [imageKey]: "" }))}
                      >
                        Restaurar original
                      </button>
                    )}
                  </div>
                  <div className="footer-editor-fields" style={{ marginTop: 14 }}>
                    {[
                      { key: titleKey, label: "Título de la fotografía" },
                      { key: altKey, label: "Descripción accesible (texto alternativo)" },
                      { key: captionKey, label: "Crédito o descripción", multiline: true },
                    ].map((field) => (
                      <div className={`field ${field.multiline ? "footer-editor-field-wide" : ""}`} key={field.key}>
                        <label htmlFor={`footer-${field.key}`}>{field.label}</label>
                        {field.multiline ? (
                          <textarea
                            id={`footer-${field.key}`}
                            className="textarea"
                            rows={2}
                            maxLength={FOOTER_FIELD_LIMITS[field.key]}
                            required
                            value={footerContent[field.key]}
                            onChange={(event) => setFooterContent((current) => ({
                              ...current,
                              [field.key]: event.target.value,
                            }))}
                          />
                        ) : (
                          <input
                            id={`footer-${field.key}`}
                            className="input"
                            maxLength={FOOTER_FIELD_LIMITS[field.key]}
                            required
                            value={footerContent[field.key]}
                            onChange={(event) => setFooterContent((current) => ({
                              ...current,
                              [field.key]: event.target.value,
                            }))}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </section>

          <div className="footer-editor-grid">
            {FOOTER_EDITOR_GROUPS.map((group) => (
              <section className="footer-editor-group" key={group.title}>
                <h3 className="font-display">{group.title}</h3>
                <div className="footer-editor-fields">
                  {group.fields.map((field) => (
                    <div className={`field ${field.multiline ? "footer-editor-field-wide" : ""}`} key={field.key}>
                      <label htmlFor={`footer-${field.key}`}>{field.label}</label>
                      {field.multiline ? (
                        <textarea
                          id={`footer-${field.key}`}
                          className="textarea"
                          rows={3}
                          maxLength={FOOTER_FIELD_LIMITS[field.key]}
                          required
                          value={footerContent[field.key]}
                          onChange={(event) => setFooterContent((current) => ({
                            ...current,
                            [field.key]: event.target.value,
                          }))}
                        />
                      ) : (
                        <input
                          id={`footer-${field.key}`}
                          className="input"
                          maxLength={FOOTER_FIELD_LIMITS[field.key]}
                          required
                          value={footerContent[field.key]}
                          onChange={(event) => setFooterContent((current) => ({
                            ...current,
                            [field.key]: event.target.value,
                          }))}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
          <section className="footer-editor-group" style={{ marginTop: 18 }}>
            <h3 className="font-display">Cobros manuales Yape / Plin</h3>
            <p className="footer-editor-note">
              El número por sí solo no genera un QR de cobro válido. Para habilitar cada método, configura el teléfono y sube el QR oficial de la cuenta comercial; los pagos seguirán requiriendo verificación administrativa.
            </p>
            <div className="grid-2">
              {[
                { provider: "yape", title: "Yape" },
                { provider: "plin", title: "Plin" },
              ].map(({ provider, title }) => (
                <div className="footer-editor-group" key={provider}>
                  <h3 className="font-display">{title}</h3>
                  <div className="footer-editor-fields">
                    <div className="field">
                      <label htmlFor={`footer-${provider}-phone`}>Número</label>
                      <input
                        id={`footer-${provider}-phone`}
                        type="tel"
                        className="input"
                        maxLength={25}
                        value={footerContent[`${provider}_phone`]}
                        onChange={(event) => setFooterContent((current) => ({
                          ...current,
                          [`${provider}_phone`]: event.target.value,
                        }))}
                        placeholder="+51 999 999 999"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor={`footer-${provider}-holder`}>Titular de la cuenta</label>
                      <input
                        id={`footer-${provider}-holder`}
                        className="input"
                        maxLength={120}
                        value={footerContent[`${provider}_holder`]}
                        onChange={(event) => setFooterContent((current) => ({
                          ...current,
                          [`${provider}_holder`]: event.target.value,
                        }))}
                        placeholder="Nombre del titular"
                      />
                    </div>
                    <div className="field footer-editor-field-wide">
                      <label htmlFor={`footer-${provider}-qr`}>QR oficial de cobro (BMP, PNG, JPG/JPEG o WebP; hasta 256 KB)</label>
                      <div className="footer-editor-image-row">
                        {footerContent[`${provider}_qr_image`] && (
                          <img
                            src={footerContent[`${provider}_qr_image`]}
                            alt={`Vista previa QR ${title}`}
                            className="footer-editor-image-preview"
                          />
                        )}
                        <div className="footer-editor-upload">
                          <input
                            id={`footer-${provider}-qr`}
                            type="file"
                            accept="image/bmp,image/png,image/jpeg,image/webp"
                            onChange={(event) => handleFooterImageUpload(`${provider}_qr_image`, event)}
                          />
                          <span className="footer-editor-note" style={{ margin: 0 }}>
                            {footerContent[`${provider}_phone`] && footerContent[`${provider}_qr_image`]
                              ? "Configurado"
                              : "Inactivo hasta completar número y QR oficial"}
                          </span>
                        </div>
                        {footerContent[`${provider}_qr_image`] && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setFooterContent((current) => ({
                              ...current,
                              [`${provider}_qr_image`]: "",
                            }))}
                          >
                            Quitar QR
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <div className="footer-editor-actions">
            <p>Los enlaces conservan sus destinos. Los pagos Yape/Plin requieren el QR oficial y revisión del administrador.</p>
            <button type="submit" className="btn btn-primary" disabled={savingFooter}>
              <Check size={16} /> {savingFooter ? "Guardando…" : "Guardar cambios"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

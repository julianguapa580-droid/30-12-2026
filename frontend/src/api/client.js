const API_BASE = import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL.replace(/\/$/, "")}/api` : "/api";

export function getStoredToken() {
  try {
    return localStorage.getItem("llambayec_token") || "";
  } catch {
    return "";
  }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem("llambayec_token", token);
    else localStorage.removeItem("llambayec_token");
  } catch {
    // ignore storage errors
  }
}

export async function apiRequest(path, { method = "GET", body, headers = {}, auth = true } = {}) {
  const token = auth ? getStoredToken() : "";
  const reqHeaders = {
    ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...headers,
  };

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: reqHeaders,
    credentials: "include",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data = null;
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await res.json();
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Error HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function downloadFile(path, filename, bookingToken = "") {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}${path}`, {
    method: "GET",
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(bookingToken ? { "X-Booking-Token": bookingToken } : {}) },
    credentials: "include",
  });
  if (!res.ok) {
    let msg = `No se pudo descargar (${res.status})`;
    try {
      const json = await res.json();
      msg = json.error || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  baseUrl: API_BASE,
  health: () => apiRequest("/health", { auth: false }),
  getBuses: () => apiRequest("/buses", { auth: false }),
  getRoutes: (all = false) => apiRequest(`/routes${all ? "?all=1" : ""}`, { auth: all }),
  getSchedules: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
    });
    const q = qs.toString();
    return apiRequest(`/schedules${q ? `?${q}` : ""}`, { auth: Boolean(params.all) });
  },
  getSchedule: (id) => apiRequest(`/schedules/${id}`),
  getTerminalLive: () => apiRequest("/terminal/live", { auth: false }),
  getPaymentConfig: () => apiRequest("/payments/config", { auth: false }),
  getSeatDisplay: () => apiRequest("/site/seat-display", { auth: false }),
  adminSetSeatDisplay: (enabled) => apiRequest("/admin/site/seat-display", {
    method: "PUT", body: { seat_3d_enabled: enabled },
  }),
  getFooterContent: () => apiRequest("/site/footer", { auth: false }),
  adminGetFooterContent: () => apiRequest("/admin/site/footer"),

  // Auth
  register: (payload) => apiRequest("/auth/register", { method: "POST", body: payload, auth: false }),
  login: (payload) => apiRequest("/auth/login", { method: "POST", body: payload, auth: false }),
  logout: () => apiRequest("/auth/logout", { method: "POST" }),
  me: () => apiRequest("/auth/me"),
  updateProfile: (payload) => apiRequest("/auth/profile", { method: "PUT", body: payload }),
  changePassword: (payload) => apiRequest("/auth/change-password", { method: "POST", body: payload }),
  forgotPassword: (email) => apiRequest("/auth/forgot-password", { method: "POST", body: { email }, auth: false }),
  resetPassword: (payload) => apiRequest("/auth/reset-password", { method: "POST", body: payload, auth: false }),

  // Bookings & Payments
  createBooking: (payload) => apiRequest("/bookings", { method: "POST", body: payload }),
  myBookings: () => apiRequest("/bookings/mine"),
  lookupBooking: (code, bookingToken = "") => apiRequest(`/bookings/lookup/${encodeURIComponent(code)}`, { headers: bookingToken ? { "X-Booking-Token": bookingToken } : {} }),
  cancelBooking: (id) => apiRequest(`/bookings/${id}/cancel`, { method: "POST" }),
  initiatePayment: (payload, bookingToken = "") => apiRequest("/payments/initiate", { method: "POST", body: payload, headers: bookingToken ? { "X-Booking-Token": bookingToken } : {} }),
  downloadReceipt: (code, bookingToken = "") => downloadFile(`/bookings/${encodeURIComponent(code)}/receipt.pdf`, `comprobante-llambayec-${code}.pdf`, bookingToken),

  // Admin
  adminDashboard: () => apiRequest("/admin/dashboard"),
  adminClearSummary: () => apiRequest("/admin/summary", { method: "DELETE" }),
  adminUpdateFooterContent: (payload) => apiRequest("/admin/site/footer", { method: "PUT", body: payload }),
  adminCreateBus: (payload) => apiRequest("/admin/buses", { method: "POST", body: payload }),
  adminUpdateBus: (id, payload) => apiRequest(`/admin/buses/${id}`, { method: "PUT", body: payload }),
  adminUpdateSeatNumbers: (id, seat_numbers) => apiRequest(`/admin/buses/${id}/seat-numbers`, { method: "PUT", body: { seat_numbers } }),
  adminStandardNumbering: id => apiRequest(`/admin/buses/${id}/standard-numbering`, { method: "POST" }),
  adminDeleteBus: (id) => apiRequest(`/admin/buses/${id}`, { method: "DELETE" }),
  adminCreateRoute: (payload) => apiRequest("/admin/routes", { method: "POST", body: payload }),
  adminUpdateRoute: (id, payload) => apiRequest(`/admin/routes/${id}`, { method: "PUT", body: payload }),
  adminDeleteRoute: (id) => apiRequest(`/admin/routes/${id}`, { method: "DELETE" }),
  adminCreateSchedule: (payload) => apiRequest("/admin/schedules", { method: "POST", body: payload }),
  adminUpdateSchedule: (id, payload) => apiRequest(`/admin/schedules/${id}`, { method: "PUT", body: payload }),
  adminDeleteSchedule: (id) => apiRequest(`/admin/schedules/${id}`, { method: "DELETE" }),
  adminBookings: () => apiRequest("/admin/bookings"),
  adminPayments: () => apiRequest("/admin/payments"),
  adminVerifyPayment: (id, payload) => apiRequest(`/payments/${id}/verify`, { method: "POST", body: payload }),
  adminPassengers: () => apiRequest("/admin/passengers"),
  adminUsers: () => apiRequest("/admin/users"),
  adminUpdateUser: (id, payload) => apiRequest(`/admin/users/${id}`, { method: "PUT", body: payload }),
  adminDeleteUser: (id) => apiRequest(`/admin/users/${id}`, { method: "DELETE" }),
  downloadAdminPdf: () => downloadFile("/admin/reports/pdf", "reporte-llambayec.pdf"),
  downloadAdminExcel: () => downloadFile("/admin/reports/excel", "reporte-llambayec.xlsx"),
};

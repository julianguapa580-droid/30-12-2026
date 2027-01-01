import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Clock3, MapPin, RefreshCw, Ticket } from "lucide-react";
import { api } from "../api/client";
import { useToast } from "../components/ToastContainer";

export default function TerminalPage() {
  const [departures, setDepartures] = useState([]);
  const [loading, setLoading] = useState(false);
  const { notify } = useToast();

  const loadDepartures = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.getTerminalLive();
      setDepartures(response.departures || []);
    } catch (error) {
      notify(`No se pudieron cargar las salidas: ${error.message}`, "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadDepartures();
  }, [loadDepartures]);

  return (
    <div className="container page-top">
      <header className="page-heading page-heading-row">
        <div>
          <span className="section-eyebrow"><MapPin size={14} /> Información de viaje</span>
          <h1 className="section-title">Horarios y salidas</h1>
          <p className="section-subtitle">Consulta destinos, horarios, andenes y asientos disponibles.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={loadDepartures} disabled={loading}>
          <RefreshCw size={16} /> {loading ? "Actualizando…" : "Actualizar horarios"}
        </button>
      </header>

      <figure className="terminal-photo panel">
        <img src="/images/peru-intercity-coach.jpg" alt="Autobús interprovincial peruano estacionado antes de su salida" />
        <figcaption>Fotografía referencial de transporte interprovincial en Perú · Mmartin 18 / Wikimedia Commons · Dominio público</figcaption>
      </figure>

      <section className="section terminal-schedule-section">
        <div className="section-header">
          <span className="section-eyebrow"><Clock3 size={14} /> Programación</span>
          <h2 className="section-title">Próximas salidas</h2>
        </div>
        {departures.length ? (
          <div className="table-wrap panel">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ruta</th>
                  <th>Fecha</th>
                  <th>Salida / llegada</th>
                  <th>Andén</th>
                  <th>Servicio</th>
                  <th>Asientos libres</th>
                  <th>Tarifa</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {departures.map((trip) => (
                  <tr key={trip.id}>
                    <td><strong>{trip.origin} → {trip.destination}</strong></td>
                    <td>{trip.departure_date}</td>
                    <td>{trip.departure_time} / {trip.arrival_time}</td>
                    <td>{trip.platform}</td>
                    <td>{trip.bus?.service_class || trip.bus?.name || "Interprovincial"}</td>
                    <td>{trip.available_count} / {trip.capacity}</td>
                    <td><strong>Desde S/ {Number(trip.price).toFixed(2)}</strong></td>
                    <td><Link to={`/reservas?schedule=${trip.id}`} className="btn btn-primary btn-sm"><Ticket size={14} /> Reservar</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="panel empty-state">
            No hay salidas programadas para mostrar.
            <Link to="/reservas" className="text-link">Buscar viajes <ArrowRight size={15} /></Link>
          </div>
        )}
      </section>
    </div>
  );
}

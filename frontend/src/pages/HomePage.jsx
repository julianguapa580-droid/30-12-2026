import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Bus, CalendarDays, Clock3, MapPin, Search, ShieldCheck } from "lucide-react";
import { api } from "../api/client";
import { useToast } from "../components/ToastContainer";
import { DEFAULT_FOOTER_CONTENT, FOOTER_CONTENT_UPDATED_EVENT } from "../constants/footerContent";
import { buildSiteKicker } from "../utils/siteBrand";
import { peruToday } from "../utils/peruDate";

const FALLBACK_ORIGINS = ["Chiclayo", "Lima", "Trujillo", "Lambayeque"];
const FALLBACK_DESTINATIONS = ["Lima", "Chiclayo", "Trujillo", "Piura", "Cajamarca", "Tarapoto"];

export default function HomePage() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const heroVideoRef = useRef(null);
  const [routesData, setRoutesData] = useState({ routes: [], origins: [], destinations: [] });
  const [departures, setDepartures] = useState([]);
  const [siteContent, setSiteContent] = useState(DEFAULT_FOOTER_CONTENT);
  const [origin, setOrigin] = useState("Chiclayo");
  const [destination, setDestination] = useState("Lima");
  const [travelDate, setTravelDate] = useState(peruToday);

  useEffect(() => {
    api.getRoutes().then(setRoutesData)
      .catch(err => notify(`No se pudieron cargar las rutas: ${err.message}`, "error"));
    api.getTerminalLive().then(terminal => setDepartures(terminal.departures || []))
      .catch(err => notify(`No se pudieron cargar las salidas: ${err.message}`, "error"));
  }, [notify]);

  useEffect(() => {
    let active = true;
    const handleContentUpdate = (event) => {
      if (event.detail) setSiteContent({ ...DEFAULT_FOOTER_CONTENT, ...event.detail });
    };

    window.addEventListener(FOOTER_CONTENT_UPDATED_EVENT, handleContentUpdate);
    api.getFooterContent()
      .then((response) => {
        if (active && response.footer) {
          setSiteContent({ ...DEFAULT_FOOTER_CONTENT, ...response.footer });
        }
      })
      .catch((error) => notify(`No se pudo cargar el contenido del sitio: ${error.message}`, "error"));

    return () => {
      active = false;
      window.removeEventListener(FOOTER_CONTENT_UPDATED_EVENT, handleContentUpdate);
    };
  }, [notify]);

  useEffect(() => {
    const video = heroVideoRef.current;
    if (!video) return undefined;

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

    const syncPlayback = () => {
      if (motionPreference.matches) {
        video.pause();
        return;
      }

      video.play()
        .catch((error) => {
          if (error.name !== "AbortError") {
            console.error("No se pudo reproducir el video de portada:", error);
          }
        });
    };

    syncPlayback();
    motionPreference.addEventListener("change", syncPlayback);
    return () => {
      motionPreference.removeEventListener("change", syncPlayback);
    };
  }, []);

  const handleSearch = (event) => {
    event.preventDefault();
    const query = new URLSearchParams();
    if (origin) query.set("origin", origin);
    if (destination) query.set("destination", destination);
    if (travelDate) query.set("date", travelDate);
    navigate(`/reservas?${query.toString()}`);
  };

  return (
    <div>
      <section className="home-hero">
        <video
          ref={heroVideoRef}
          className="home-hero-photo"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/images/peru-intercity-coach.jpg"
          aria-hidden="true"
        >
          <source src="/videos/llambayec-express-showcase.mp4" type="video/mp4" />
        </video>
        <div className="home-hero-shade" />
        <div className="container home-hero-content">
          <span className="hero-kicker">{buildSiteKicker(siteContent)}</span>
          <h1>Tu próximo viaje empieza aquí.</h1>
          <p>Conectamos Chiclayo con los principales destinos del norte y la capital con un servicio seguro y confiable.</p>
          <Link to="/reservas" className="btn btn-primary">
            Encuentra tu viaje <ArrowRight size={17} />
          </Link>
        </div>
      </section>

      <div className="container booking-search-wrap">
        <form className="booking-search panel" onSubmit={handleSearch}>
          <div className="field">
            <label htmlFor="qs-origin">Origen</label>
            <select id="qs-origin" className="select" value={origin} onChange={(event) => setOrigin(event.target.value)}>
              {(routesData.origins.length ? routesData.origins : FALLBACK_ORIGINS).map((city) => (
                <option key={city} value={city}>{city}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="qs-dest">Destino</label>
            <select id="qs-dest" className="select" value={destination} onChange={(event) => setDestination(event.target.value)}>
              {(routesData.destinations.length ? routesData.destinations : FALLBACK_DESTINATIONS).map((city) => (
                <option key={city} value={city}>{city}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="qs-date">Fecha de viaje</label>
            <input id="qs-date" type="date" className="input" min={peruToday()} value={travelDate} onChange={(event) => setTravelDate(event.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary search-submit">
            <Search size={17} /> Buscar salidas
          </button>
        </form>
      </div>

      <section className="section">
        <div className="container">
          <div className="section-header">
            <span className="section-eyebrow">Viaja con tranquilidad</span>
            <h2 className="section-title">Un servicio pensado para tu viaje</h2>
          </div>
          <div className="service-grid">
            <article className="service-card panel">
              <span className="service-icon"><Bus size={22} /></span>
              <h3>Unidades equipadas</h3>
              <p>Consulta la clase de servicio y disponibilidad de cada salida antes de reservar.</p>
            </article>
            <article className="service-card panel">
              <span className="service-icon"><ShieldCheck size={22} /></span>
              <h3>Reserva protegida</h3>
              <p>Selecciona tus asientos, registra a tus pasajeros y consulta tu comprobante en línea.</p>
            </article>
            <article className="service-card panel">
              <span className="service-icon"><Clock3 size={22} /></span>
              <h3>Horarios claros</h3>
              <p>Revisa las próximas salidas y organiza tu itinerario con información actualizada.</p>
            </article>
          </div>
        </div>
      </section>

      <section className="section section-muted">
        <div className="container">
          <div className="section-heading-row">
            <div className="section-header">
              <span className="section-eyebrow">Próximos servicios</span>
              <h2 className="section-title">Salidas disponibles</h2>
            </div>
            <Link to="/terminal" className="text-link">Ver horarios <ArrowRight size={16} /></Link>
          </div>
          {departures.length > 0 ? (
            <div className="departure-list">
              {departures.slice(0, 4).map((trip) => (
                <article className="departure-card panel" key={trip.id}>
                  <div className="departure-route">
                    <span>{trip.origin}</span>
                    <span className="route-line" aria-hidden="true" />
                    <span>{trip.destination}</span>
                  </div>
                  <div className="departure-detail"><CalendarDays size={16} /> {trip.departure_date}</div>
                  <div className="departure-detail"><Clock3 size={16} /> {trip.departure_time}</div>
                  <div className="departure-price">Desde S/ {Number(trip.price).toFixed(2)}</div>
                  <Link to={`/reservas?schedule=${trip.id}`} className="btn btn-secondary btn-sm">Elegir asientos</Link>
                </article>
              ))}
            </div>
          ) : (
            <div className="panel empty-state">Consulta los horarios disponibles para ver las próximas salidas.</div>
          )}
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-heading-row">
            <div className="section-header">
              <span className="section-eyebrow">{siteContent.home_fleet_eyebrow}</span>
              <h2 className="section-title">{siteContent.home_fleet_title}</h2>
              <p className="section-subtitle">{siteContent.home_fleet_description}</p>
            </div>
            <Link to="/flota" className="text-link">{siteContent.home_fleet_link_label} <ArrowRight size={16} /></Link>
          </div>
          <div className="photo-feature-grid">
            <figure className="photo-feature panel">
              {siteContent.home_fleet_bus_image_visible !== false && (
                <img
                  src={siteContent.home_fleet_bus_image || "/images/peru-intercity-coach.jpg"}
                  alt={siteContent.home_fleet_bus_alt}
                  loading="lazy"
                />
              )}
              <figcaption>
                <span>{siteContent.home_fleet_bus_title}</span>
                <small>{siteContent.home_fleet_bus_caption}</small>
              </figcaption>
            </figure>
            <figure className="photo-feature panel">
              {siteContent.home_fleet_interior_image_visible !== false && (
                <img
                  src={siteContent.home_fleet_interior_image || "/images/coach-interior-seats.jpg"}
                  alt={siteContent.home_fleet_interior_alt}
                  loading="lazy"
                />
              )}
              <figcaption>
                <span>{siteContent.home_fleet_interior_title}</span>
                <small>{siteContent.home_fleet_interior_caption}</small>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      {routesData.routes.length > 0 && (
        <section className="section section-muted">
          <div className="container">
            <div className="section-header">
              <span className="section-eyebrow"><MapPin size={14} /> Destinos</span>
              <h2 className="section-title">Rutas que te acercan</h2>
            </div>
            <div className="grid-3">
              {routesData.routes.slice(0, 6).map((route) => (
                <article className="route-card panel" key={route.id}>
                  <div className="route-card-heading">
                    <MapPin size={18} />
                    <span>{route.distance_km} km</span>
                  </div>
                  <h3>{route.origin} <span>→</span> {route.destination}</h3>
                  <p>{route.description}</p>
                  <div className="route-card-footer">
                    <strong>Desde S/ {Number(route.base_price).toFixed(2)}</strong>
                    <Link to={`/reservas?origin=${encodeURIComponent(route.origin)}&destination=${encodeURIComponent(route.destination)}`} className="text-link">Reservar <ArrowRight size={15} /></Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Bus, CheckCircle2 } from "lucide-react";
import { api } from "../api/client";
import { useToast } from "../components/ToastContainer";
import BusShowroom3D from "../components/BusShowroom3D";

export default function FleetPage() {
  const [buses, setBuses] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const { notify } = useToast();

  useEffect(() => {
    api.getBuses()
      .then((response) => {
        const fleet = response.buses || [];
        setBuses(fleet);
        setSelectedId(fleet[0]?.id ?? null);
      })
      .catch((error) => notify(`No se pudo cargar la flota: ${error.message}`, "error"));
  }, [notify]);

  const selectedBus = buses.find((bus) => bus.id === selectedId) || null;

  return (
    <div className="container page-top">
      <header className="page-heading">
        <span className="section-eyebrow"><Bus size={14} /> Flota</span>
        <h1 className="section-title">Unidades para viajar por carretera</h1>
        <p className="section-subtitle">Consulta las características y servicios de las unidades registradas.</p>
      </header>

      <section className="fleet-viewer-section">
        <div className="section-heading-row">
          <div className="section-header">
            <span className="section-eyebrow">Visor 3D estático</span>
            <h2 className="section-title">{selectedBus?.name || "Explora nuestra flota"}</h2>
            <p className="section-subtitle">
              Gira el modelo y acerca la vista manualmente. El visor usa el archivo GLB/GLTF autorizado configurado para la unidad.
            </p>
          </div>
          {selectedBus && <span className="badge badge-blue">{selectedBus.brand_model}</span>}
        </div>
        <BusShowroom3D glbUrl={selectedBus?.glb_url || null} height={500} />
        {buses.length > 1 && (
          <div className="fleet-picker" aria-label="Seleccionar unidad">
            {buses.map((bus) => (
              <button
                type="button"
                key={bus.id}
                className={`fleet-picker-option ${selectedId === bus.id ? "active" : ""}`}
                onClick={() => setSelectedId(bus.id)}
              >
                {bus.name}
                <small>{bus.service_class}</small>
              </button>
            ))}
          </div>
        )}
      </section>

      <div className="fleet-photo-grid">
        <figure className="fleet-photo panel">
          <img src="/images/peru-intercity-coach.jpg" alt="Autobús interprovincial peruano visto desde el exterior" />
          <figcaption>
            <strong>Transporte por carretera</strong>
            <span>Fotografía referencial · Mmartin 18 / Wikimedia Commons · Dominio público</span>
          </figcaption>
        </figure>
        <figure className="fleet-photo panel">
          <img src="/images/coach-interior-seats.jpg" alt="Filas de asientos para pasajeros en un autobús" />
          <figcaption>
            <strong>Espacio para pasajeros</strong>
            <span>Fotografía referencial de interior · ZidaneHartono / Wikimedia Commons · CC BY-SA 4.0</span>
          </figcaption>
        </figure>
      </div>

      <section className="section fleet-list-section">
        <div className="section-header">
          <span className="section-eyebrow">Unidades registradas</span>
          <h2 className="section-title">Información de la flota</h2>
        </div>
        {buses.length ? (
          <div className="grid-3">
            {buses.map((bus) => (
              <article className="fleet-card panel" key={bus.id}>
                <div className="fleet-card-top">
                  <span className="badge badge-blue">{bus.service_class}</span>
                  <span className={`badge ${bus.status === "active" ? "badge-emerald" : "badge-amber"}`}>
                    {bus.status === "active" ? "Operativo" : bus.status}
                  </span>
                </div>
                <h3>{bus.name}</h3>
                <p className="fleet-model">{bus.brand_model} · {bus.capacity} asientos</p>
                <p className="fleet-plate">Placa: {bus.plate}</p>
                <div className="fleet-amenities">
                  {(bus.amenities || []).map((amenity) => (
                    <span key={amenity}><CheckCircle2 size={14} /> {amenity}</span>
                  ))}
                </div>
                <Link to="/reservas" className="btn btn-secondary btn-sm">Buscar viajes <ArrowRight size={15} /></Link>
              </article>
            ))}
          </div>
        ) : (
          <div className="panel empty-state">No hay unidades disponibles para mostrar en este momento.</div>
        )}
      </section>
    </div>
  );
}

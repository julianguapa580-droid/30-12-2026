import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bus, Mail, MapPin, Phone, Shield } from "lucide-react";
import { api } from "../api/client";
import { DEFAULT_FOOTER_CONTENT, FOOTER_CONTENT_UPDATED_EVENT } from "../constants/footerContent";
import { getSiteName } from "../utils/siteBrand";

export default function Footer() {
  const [content, setContent] = useState(DEFAULT_FOOTER_CONTENT);

  useEffect(() => {
    let active = true;
    const handleFooterContentUpdate = (event) => {
      if (event.detail) {
        setContent({ ...DEFAULT_FOOTER_CONTENT, ...event.detail });
      }
    };

    window.addEventListener(FOOTER_CONTENT_UPDATED_EVENT, handleFooterContentUpdate);
    api.getFooterContent()
      .then((response) => {
        if (active && response.footer) {
          setContent({ ...DEFAULT_FOOTER_CONTENT, ...response.footer });
        }
      })
      .catch((error) => console.error("No se pudo cargar el pie de página:", error));

    return () => {
      active = false;
      window.removeEventListener(FOOTER_CONTENT_UPDATED_EVENT, handleFooterContentUpdate);
    };
  }, []);

  return (
    <footer className="footer">
      <div className="container">
        <div className="grid-4" style={{ marginBottom: 36 }}>
          <div>
            <div className="brand" style={{ marginBottom: 14 }}>
              {content.brand_logo_image ? (
                <img src={content.brand_logo_image} alt={getSiteName(content)} className="brand-logo-image" />
              ) : (
                <>
                  <span className="brand-mark"><Bus size={18} /></span>
                  <span>{getSiteName(content)}</span>
                </>
              )}
            </div>
            <p style={{ color: "var(--silver-muted)", fontSize: "0.88rem", lineHeight: 1.6, margin: 0 }}>
              {content.company_description}
            </p>
          </div>

          <div>
            <h4 className="font-display" style={{ fontSize: "0.85rem", margin: "0 0 14px", color: "var(--neon-blue)" }}>
              {content.travel_heading}
            </h4>
            <div style={{ display: "flex", flexDirection: "column", gap: 9, fontSize: "0.88rem", color: "var(--silver-muted)" }}>
              <Link to="/flota">{content.fleet_link_label}</Link>
              <Link to="/terminal">{content.schedules_link_label}</Link>
              <Link to="/reservas">{content.bookings_link_label}</Link>
              <Link to="/perfil">{content.account_link_label}</Link>
            </div>
          </div>

          <div>
            <h4 className="font-display" style={{ fontSize: "0.85rem", margin: "0 0 14px", color: "var(--neon-blue)" }}>
              {content.contact_heading}
            </h4>
            <div style={{ display: "flex", flexDirection: "column", gap: 9, fontSize: "0.88rem", color: "var(--silver-muted)" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <MapPin size={15} color="#38bdf8" /> {content.contact_address}
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Phone size={15} color="#38bdf8" /> {content.contact_phone}
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Mail size={15} color="#38bdf8" /> {content.contact_email}
              </span>
            </div>
          </div>

          <div>
            <h4 className="font-display" style={{ fontSize: "0.85rem", margin: "0 0 14px", color: "var(--neon-blue)" }}>
              {content.security_heading}
            </h4>
            <p style={{ color: "var(--silver-muted)", fontSize: "0.86rem", lineHeight: 1.55, margin: "0 0 10px" }}>
              {content.security_description}
            </p>
            <span className="badge badge-emerald">
              <Shield size={12} /> {content.security_badge}
            </span>
          </div>
        </div>

        <div
          style={{
            borderTop: "1px solid rgba(148,163,184,0.14)",
            paddingTop: 20,
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            gap: 10,
            fontSize: "0.82rem",
            color: "var(--silver-muted)",
          }}
        >
          <span>{content.copyright_text}</span>
          <span>{content.service_status_text}</span>
        </div>
      </div>
    </footer>
  );
}

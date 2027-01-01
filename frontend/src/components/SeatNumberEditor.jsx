import { Fragment, useMemo, useState } from "react";
import { api } from "../api/client";
import { getBusLayout } from "../utils/busLayout";
import "./SeatNumberEditor.css";

export default function SeatNumberEditor({ bus, onClose, onSaved, notify }) {
  const layout = useMemo(() => getBusLayout(bus.capacity, bus.seat_numbers, bus.vip_seat_count), [bus.capacity, bus.seat_numbers, bus.vip_seat_count]);
  const [numbers, setNumbers] = useState(() =>
    (bus.seat_numbers || Array.from({ length: bus.capacity }, (_, i) => i + 1)).map(String)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event) {
    event.preventDefault();
    const values = numbers.map(Number);
    if (values.some(n => !Number.isInteger(n) || n < 1 || n > 2147483647) || new Set(values).size !== values.length) {
      setError("Cada asiento necesita un número entero positivo único, considerando ambos pisos.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const result = await api.adminUpdateSeatNumbers(bus.id, values);
      setNumbers(result.bus.seat_numbers.map(String));
      notify("Numeración de asientos guardada.", "success");
      onSaved(result.bus);
    } catch (err) {
      setError(err.message || "No se pudo guardar la numeración.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form id="seat-number-editor" className="glass-panel seat-number-editor" onSubmit={save}>
      <div className="seat-number-heading">
        <div><h3>Numeración de asientos</h3><p>{bus.name} · {bus.plate}</p></div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cerrar</button>
      </div>
      <p>Haz clic en cualquier número para editarlo en el primer o segundo piso. Cada número debe ser único en el autobús. Los asientos reservados o bloqueados conservan su numeración.</p>
      <div className="seat-number-decks">
        {layout.decks.map(deck => (
          <section className="seat-number-plan" key={deck.id} aria-label={deck.name}>
            <h4>{deck.name} · {deck.service}</h4>
            <div className="seat-number-front">Frente del autobús</div>
            {deck.stairsAfterRow < 0 && <div className="seat-number-stairs">Escalera</div>}
            {deck.rows.map(row => (
              <Fragment key={row.row}><div className="seat-number-row">
                <span className="seat-number-row-label">Fila {row.row + 1}</span>
                <div className="seat-number-inputs" style={{ gridTemplateColumns: deck.type === "vip" ? "1fr 1fr .45fr 1fr" : "1fr 1fr .45fr 1fr 1fr" }}>
                  {row.seats.map((seat, index) => (
                    <label key={seat.slot} style={{ gridColumn: index >= 2 ? index + 2 : index + 1 }}>
                      <span className="seat-number-sr">{deck.name}, fila {row.row + 1}, posición {index + 1}</span>
                      <input className="input" type="number" min="1" step="1" required
                        value={numbers[seat.slot]} onChange={e => {
                          const value = e.target.value;
                          setNumbers(previous => previous.map((n, i) => i === seat.slot ? value : n));
                          setError("");
                        }} />
                    </label>
                  ))}
                </div>
              </div>{row.row === deck.stairsAfterRow && <div className="seat-number-stairs">Escalera</div>}</Fragment>
            ))}
            <div className="seat-number-back">Parte trasera</div>
          </section>
        ))}
      </div>
      {error && <p role="alert" className="seat-number-error">{error}</p>}
      <button className="btn btn-primary" type="submit" disabled={saving}>{saving ? "Guardando…" : "Guardar numeración"}</button>
    </form>
  );
}

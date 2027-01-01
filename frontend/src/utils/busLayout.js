/**
 * Distribución oficial de la cabina del bus de dos pisos.
 *
 * Segundo piso: 48 butacas reclinables en configuración 2+2, números 1-48.
 * Primer piso: 12 butacas VIP 180° en configuración 2+1, números 49-60.
 *
 * La escalera compacta se ubica después de la fila de los asientos 15 y 16.
 * La cantidad de plazas de cada piso se configura por unidad.
 */

export const CABIN_DIMENSIONS = {
  halfWidth: 1.2,
  frontZ: 3.95,
  rearZ: -5.3,
  lowerFrontSeatZ: 0.1,
  upperFrontSeatZ: 0.1,
  lowerSeatZoneRearZ: -4.4,
  upperSeatZoneRearZ: -4.65,
  stairDepth: 2.2,
};

const DECK_META = [
  {
    id: "lower",
    name: "Primer piso",
    shortName: "Piso 1",
    service: "VIP 180°",
    type: "vip",
    seatLabel: "Butaca VIP 180°",
    distribution: "2 + 1",
    columnsLabel: "2 asientos + pasillo + 1 asiento",
    description: "Butacas cama de cuero, apoyapiernas abatible y mayor espacio entre filas.",
    xColumns: [-0.9, -0.3, 0.84],
    aisleAfterColumn: 1,
  },
  {
    id: "upper",
    name: "Segundo piso",
    shortName: "Piso 2",
    service: "Reclinable",
    type: "standard",
    seatLabel: "Butaca reclinable",
    distribution: "2 + 2",
    columnsLabel: "2 asientos + pasillo + 2 asientos",
    description: "Butacas reclinables en tejido técnico, con descansapiés y vista panorámica.",
    xColumns: [-0.92, -0.43, 0.39, 0.88],
    aisleAfterColumn: 1,
  },
];

function clampCapacity(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 60;
  return Math.max(1, Math.round(n));
}

export function getBusLayout(capacity = 60, seatNumbers = null, vipSeatCount = null) {
  const total = clampCapacity(capacity);
  const lowerCount = vipSeatCount == null ? Math.min(12, total)
    : Math.max(0, Math.min(total, Math.round(Number(vipSeatCount) || 0)));
  const upperCount = total - lowerCount;
  const upperRows = Math.ceil(upperCount / 4);
  const upperNumbers = Array.isArray(seatNumbers) && seatNumbers.length === total
    ? seatNumbers.slice(lowerCount) : Array.from({ length: upperCount }, (_, i) => i + 1);
  const row15 = upperNumbers.findIndex(n => Number(n) === 15);
  const row16 = upperNumbers.findIndex(n => Number(n) === 16);
  const stairAfterRow = Math.max(1, row15 >= 0 && row16 >= 0
    ? Math.floor(Math.max(row15, row16) / 4) + 1 : Math.min(4, upperRows || 1));
  const stairFront = CABIN_DIMENSIONS.upperFrontSeatZ - (stairAfterRow - 1) * 1.12 - 0.68;
  const stairs = {
    frontZ: stairFront,
    rearZ: stairFront - CABIN_DIMENSIONS.stairDepth,
    centerZ: stairFront - CABIN_DIMENSIONS.stairDepth / 2,
  };
  const lowerStairs = { frontZ: 3.25, rearZ: 0.95, centerZ: 2.1 };
  const lowerRearZ = CABIN_DIMENSIONS.rearZ - Math.max(0, upperRows - 5) * 1.12;
  let rearZ = CABIN_DIMENSIONS.rearZ;

  const counts = { lower: lowerCount, upper: upperCount };
  const seats = [];
  const decks = [];

  DECK_META.forEach((meta) => {
    const count = counts[meta.id];
    if (count <= 0) return;

    const colCount = meta.xColumns.length;
    const rowCount = Math.ceil(count / colCount);
    const isLower = meta.id === "lower";
    const frontZ = isLower ? CABIN_DIMENSIONS.lowerFrontSeatZ : CABIN_DIMENSIONS.upperFrontSeatZ;
    const defaultSpacing = isLower ? 1.22 : 1.12;
    const spacing = isLower && rowCount > 1
      ? Math.min(defaultSpacing, (frontZ - CABIN_DIMENSIONS.lowerSeatZoneRearZ) / (rowCount - 1))
      : defaultSpacing;

    const startNumber = isLower ? 1 : lowerCount + 1;
    const rowObjects = [];

    for (let row = 0; row < rowCount; row += 1) {
      let z = frontZ - row * spacing;
      if (!isLower && row >= stairAfterRow) {
        z = stairs.rearZ - 0.65 - (row - stairAfterRow) * spacing;
      }
      if (!isLower) rearZ = Math.min(rearZ, z - 0.9);
      const rowSeats = [];
      for (let col = 0; col < colCount; col += 1) {
        const index = row * colCount + col;
        if (index >= count) break;
        const slot = startNumber + index - 1;
        const number = Array.isArray(seatNumbers) && seatNumbers.length === total
          ? seatNumbers[slot] : (isLower ? upperCount + index + 1 : index + 1);
        const seat = {
          number,
          slot,
          deck: meta.id,
          deckName: meta.name,
          type: meta.type,
          service: meta.service,
          row,
          column: col,
          x: meta.xColumns[col],
          z,
        };
        seats.push(seat);
        rowSeats.push(seat);
      }
      rowObjects.push({ row, z, seats: rowSeats });
    }

    decks.push({
      ...meta,
      capacity: count,
      rowCount,
      rows: rowObjects,
      firstSeat: startNumber,
      lastSeat: startNumber + count - 1,
      spacing,
      stairsAfterRow: isLower ? null : stairAfterRow - 1,
    });
  });

  seats.sort((a, b) => a.number - b.number);
  decks.sort((a, b) => (a.id === "upper" ? -1 : 1) - (b.id === "upper" ? -1 : 1));

  return {
    total,
    rearZ: Math.min(rearZ, stairs.rearZ - 0.6),
    stairs,
    lowerStairs,
    lowerRearZ,
    lowerCount,
    upperCount,
    decks,
    seats,
    seatByNumber: new Map(seats.map((seat) => [seat.number, seat])),
    getDeck(deckId) {
      return decks.find((deck) => deck.id === deckId) || decks[0] || null;
    },
    getSeat(number) {
      return seats.find((seat) => seat.number === Number(number)) || null;
    },
  };
}

export function seatDeck(layout, seatNumber) {
  return layout.seatByNumber.get(Number(seatNumber))?.deck || "lower";
}

export function seatLocationLabel(layout, seatNumber) {
  const seat = layout.seatByNumber.get(Number(seatNumber));
  if (!seat) return `Asiento #${seatNumber}`;
  return `Asiento #${seat.number} · ${seat.deckName}`;
}

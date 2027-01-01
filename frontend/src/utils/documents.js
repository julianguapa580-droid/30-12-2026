export const DOC_TYPES = [
  {
    value: "dni",
    label: "DNI",
    shortLabel: "DNI",
    placeholder: "Ej: 72334455",
    hint: "8 dígitos",
    inputMode: "numeric",
    maxLength: 8,
  },
  {
    value: "pasaporte",
    label: "Pasaporte",
    shortLabel: "Pasaporte",
    placeholder: "Ej: AB1234567",
    hint: "6 a 20 letras o números",
    inputMode: "text",
    maxLength: 20,
  },
  {
    value: "ce",
    label: "Carné de extranjería",
    shortLabel: "CE",
    placeholder: "Ej: 001234567",
    hint: "6 a 20 letras o números",
    inputMode: "text",
    maxLength: 20,
  },
];

export function normalizeDocType(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (raw === "pasaporte" || raw === "passport") return "pasaporte";
  if (raw === "ce" || raw === "carne de extranjeria" || raw === "carné de extranjería" || raw === "carnet de extranjeria") {
    return "ce";
  }
  return "dni";
}

export function getDocTypeMeta(value) {
  const code = normalizeDocType(value);
  return DOC_TYPES.find((item) => item.value === code) || DOC_TYPES[0];
}

export function docTypeShortLabel(value) {
  return getDocTypeMeta(value).shortLabel;
}

export function normalizeDocumentNumber(value, docType) {
  const raw = String(value || "").trim();
  return normalizeDocType(docType) === "dni" ? raw : raw.toUpperCase();
}

export function validateDocumentNumber(value, docType) {
  const code = normalizeDocType(docType);
  const number = normalizeDocumentNumber(value, code);
  if (code === "dni") {
    return /^\d{8}$/.test(number) ? "" : "El DNI debe tener exactamente 8 dígitos.";
  }
  if (!/^[A-Za-z0-9-]{6,20}$/.test(number)) {
    return code === "pasaporte"
      ? "El pasaporte debe tener entre 6 y 20 letras o números."
      : "El carné de extranjería debe tener entre 6 y 20 letras o números.";
  }
  return "";
}

"""Tipos de documento de identidad soportados: DNI, Pasaporte y Carné de Extranjería."""
import re

DOC_TYPE_DNI = "dni"
DOC_TYPE_PASAPORTE = "pasaporte"
DOC_TYPE_CE = "ce"

DOC_TYPES = (DOC_TYPE_DNI, DOC_TYPE_PASAPORTE, DOC_TYPE_CE)

DOC_TYPE_LABELS = {
    DOC_TYPE_DNI: "DNI",
    DOC_TYPE_PASAPORTE: "Pasaporte",
    DOC_TYPE_CE: "Carné de extranjería",
}

DOC_TYPE_SHORT_LABELS = {
    DOC_TYPE_DNI: "DNI",
    DOC_TYPE_PASAPORTE: "Pasaporte",
    DOC_TYPE_CE: "CE",
}

_DOC_NUMBER_RULES = {
    DOC_TYPE_DNI: (r"^\d{8}$", "El DNI debe tener exactamente 8 dígitos."),
    DOC_TYPE_PASAPORTE: (
        r"^[A-Za-z0-9-]{6,20}$",
        "El pasaporte debe tener entre 6 y 20 letras o números.",
    ),
    DOC_TYPE_CE: (
        r"^[A-Za-z0-9-]{6,20}$",
        "El carné de extranjería debe tener entre 6 y 20 letras o números.",
    ),
}


def normalize_doc_type(value) -> str:
    """Devuelve el código canónico del tipo de documento ('dni' por defecto)."""
    raw = str(value or "").strip().lower()
    aliases = {
        "dni": DOC_TYPE_DNI,
        "pasaporte": DOC_TYPE_PASAPORTE,
        "passport": DOC_TYPE_PASAPORTE,
        "ce": DOC_TYPE_CE,
        "carne de extranjeria": DOC_TYPE_CE,
        "carné de extranjería": DOC_TYPE_CE,
        "carnet de extranjeria": DOC_TYPE_CE,
    }
    return aliases.get(raw, DOC_TYPE_DNI)


def document_type_label(value) -> str:
    return DOC_TYPE_LABELS[normalize_doc_type(value)]


def document_type_short_label(value) -> str:
    return DOC_TYPE_SHORT_LABELS[normalize_doc_type(value)]


def normalize_document_number(value, doc_type) -> str:
    number = str(value or "").strip()
    if normalize_doc_type(doc_type) == DOC_TYPE_DNI:
        return number
    return number.upper()


def validate_document_number(value, doc_type) -> str | None:
    """Devuelve un mensaje de error en español, o None si el número es válido."""
    doc_type = normalize_doc_type(doc_type)
    number = normalize_document_number(value, doc_type)
    pattern, message = _DOC_NUMBER_RULES[doc_type]
    if not re.match(pattern, number):
        return message
    return None

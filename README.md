# LLAMBAYEC EXPRESS

Plataforma de reservas interprovinciales con React, Vite, Three.js, Flask y SQLAlchemy. Usa SQLite en desarrollo y admite PostgreSQL en producción.

## Ejecutar localmente

1. En `backend`, instala las dependencias con `python -m pip install -r requirements.txt`.
2. Copia `.env.example` a `.env` si necesitas configurar el entorno. Nunca publiques el archivo ni sus claves.
3. Ejecuta `python app.py` desde `backend`.
4. En otra terminal, entra en `frontend`, ejecuta `npm ci` y después `npm run dev`.
5. Abre http://localhost:5173. Vite redirige las solicitudes de la API a http://127.0.0.1:5000.

El entorno de desarrollo crea datos y cuentas de demostración cuando la flota está vacía. Las credenciales de demostración son únicamente para uso local.

## Reservas y visor

La distribución predeterminada muestra el segundo piso con 48 asientos reclinables en 2+2, numerados del 1 al 48. El primer piso conserva 12 asientos VIP 180° en 2+1, numerados del 49 al 60. En el segundo piso la escalera compacta se ubica después de la fila que contiene los asientos 15 y 16 y no se muestra baño. La disposición del primer piso se mantiene separada. La numeración y capacidad se pueden configurar por autobús desde Administración.

En Reservas se puede cambiar de piso, girar la vista 3D y seleccionar asientos. La vista Plano ofrece una alternativa para seleccionar con teclado o pantalla táctil. Los modelos de butacas se encuentran en `frontend/public/models/`. Sustitúyelos únicamente por archivos GLB autorizados y conserva su escala y orientación.

En Administración → Autobuses se puede encender o apagar el visor 3D para todas las reservas. Al apagarlo se utiliza el plano interactivo. En Administración → Horarios se configura un precio para cada piso por salida. Los horarios existentes conservan su precio anterior en ambos pisos hasta que se editen. El servidor calcula el total según el piso de cada asiento seleccionado.

## Producción

- Configura `FLASK_ENV=production`, una base PostgreSQL y claves aleatorias independientes de al menos 32 caracteres en `SECRET_KEY` y `JWT_SECRET_KEY`.
- Para crear el primer administrador configura `INITIAL_ADMIN_EMAIL` e `INITIAL_ADMIN_PASSWORD` con una contraseña única de al menos 12 caracteres. Retira la contraseña del entorno después de crear y verificar la cuenta.
- Configura `CORS_ORIGINS`, `FRONTEND_URL` y `BACKEND_PUBLIC_URL` con los dominios HTTPS reales. El frontend desplegado debe apuntar a la API mediante `VITE_API_URL`.
- Mantén `PAYMENT_SANDBOX_MODE=false`. Para Stripe o Mercado Pago configura sus claves y el secreto de firma del webhook correspondiente. Configura las notificaciones hacia la API desde el proveedor. Yape y Plin requieren un QR oficial y número configurados por el administrador, además de verificación manual. Culqi aún no está integrado.
- Configura SMTP para el envío de enlaces de recuperación. Prueba los flujos de pago y correo con cuentas de prueba antes de habilitar cobros reales.
- Haz una copia de seguridad antes de iniciar una versión nueva sobre una base existente. El arranque incorpora columnas y puede migrar la numeración de flota. Revisa los cambios primero en una copia de la base.
- `render.yaml` incluye una configuración inicial para Render. `vercel.json` contiene la configuración del frontend para Vercel.

## Verificación

Desde `backend` ejecuta `python test_floor_pricing.py`, `python test_security.py`, `python test_seat_numbers.py` y `python test_api.py`. Estas pruebas usan SQLite en memoria. Desde `frontend` ejecuta `npm run build` y `npm audit`.

Consulta [AUDITORIA.md](AUDITORIA.md) para conocer los hallazgos, las correcciones y los límites de la verificación.

# Auditoría del sitio LLAMBAYEC EXPRESS

## Alcance

Revisión del código del frontend y backend, del flujo de reservas, del visor 3D, del acceso administrativo y de la configuración de despliegue. Se revisaron las dependencias con npm y pip-audit. Las pruebas automatizadas utilizaron SQLite en memoria.

## Correcciones realizadas

| Área | Hallazgo y corrección |
| --- | --- |
| Reservas | Se reforzó la prevención de reservas simultáneas del mismo asiento mediante bloqueo en el servidor. Se validan las salidas futuras y el estado de la ruta y del autobús. |
| Datos de pasajeros | Las reservas de invitados requieren un token secreto para consultar datos, descargar el PDF o iniciar pagos. Las cuentas autenticadas deben ser propietarias de la reserva o administradoras. |
| Sesiones | Los cambios y restablecimientos de contraseña invalidan los tokens anteriores. Se añadieron límites de intentos y protección del origen para modificaciones autenticadas mediante cookie. |
| Administración | Se restringieron consultas administrativas y cambios de rol que dejarían el sistema sin administrador. La configuración de producción exige claves seguras y un administrador inicial. |
| Pagos | Las notificaciones requieren firmas válidas y comprobación de importe y moneda. Se evitan nuevos intentos mientras existe un pago pendiente. Yape y Plin mantienen la verificación manual. Culqi se muestra como pendiente de integración. |
| Interfaz | Se corrigieron las fechas según la zona horaria de Perú, las rutas de retorno de pago y la continuación de pagos pendientes. Se separó la carga del visor y de las páginas para reducir la carga inicial. Se corrigió un error de CSS. |
| Dependencias | Se actualizó React Router y el mínimo de Flask. Se restringieron los formatos admitidos en la validación de imágenes. |

## Distribución de la cabina

Se conserva la distribución predeterminada de 48 plazas reclinables en el segundo piso, del 1 al 48, y 12 VIP en el primero, del 49 al 60. La escalera compacta del segundo piso queda después de la fila de los asientos 15 y 16. El baño del segundo piso no se muestra. La distribución del primer piso se mantiene separada y la configuración de plazas sigue disponible por autobús.

## Verificaciones

- Pasaron las pruebas de seguridad, numeración de asientos y API con las dependencias instaladas desde los requisitos actualizados.
- La compilación de producción de Vite terminó correctamente.
- La auditoría npm no encontró vulnerabilidades en las dependencias de producción al momento de la revisión.
- Se revisaron en navegador las pantallas de inicio y reservas, el visor y la vista de plano. No se realizó una prueba exhaustiva en dispositivos físicos.

## Riesgos y comprobaciones pendientes

- **Pillow**. pip-audit informó CVE-2026-137940 en la versión 13.0.0 disponible en el índice utilizado. El código limita la apertura a PNG, JPEG, WebP y BMP y no utiliza ImageMath. Esto reduce la exposición a la ruta afectada, aunque la alerta de dependencia sigue abierta. Actualiza a una versión corregida cuando esté disponible y repite la auditoría.
- **Pagos y correo**. No se realizaron cobros reales ni envíos SMTP. Comprueba webhooks, credenciales, retornos y recuperación de contraseña en un entorno de pruebas. Culqi requiere integración adicional.
- **Producción**. No se probó una instancia PostgreSQL desplegada. Antes de actualizarla, realiza una copia de seguridad y ensaya las migraciones en una copia. Configura HTTPS, dominios, claves y administrador inicial según el README.
- **Límites de acceso**. El limitador actual funciona por proceso. Para varias instancias se recomienda un límite compartido en el proxy o mediante Redis. Las reservas antiguas de invitados sin token requieren atención administrativa.
- **Modelos 3D**. La fidelidad física depende de los archivos GLB y de la distribución real de cada unidad. Valida las medidas y los servicios con el operador antes de vender plazas.

La revisión cubre el código y las pruebas indicadas. Una prueba de penetración externa y la validación de infraestructura desplegada siguen pendientes.

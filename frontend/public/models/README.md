# Modelos de flota GLB/GLTF

El showroom utiliza Three.js y `GLTFLoader` para mostrar el modelo estático de la unidad seleccionada. La órbita y el zoom son manuales; no hay rotación ni animación automática. Si una unidad no tiene un archivo configurado, se muestra una fotografía referencial en lugar de presentar una maqueta como si fuera el autobús real.

## Agregar un modelo

1. Obtén un modelo de autobús con permiso de descarga y uso para el sitio. En Sketchfab, revisa la licencia de cada modelo y descarga solo los recursos cuyo autor permita ese uso. Conserva la atribución requerida.
2. Si el recurso necesita ajustes, ábrelo en Blender, comprueba escala y orientación, reduce polígonos y tamaño de texturas para web y expórtalo como **glTF 2.0 Binary (.glb)** con materiales y texturas incluidos.
3. Copia el `.glb` a `frontend/public/models/`, por ejemplo `frontend/public/models/coach-vip.glb`.
4. En **Administración → Autobuses**, registra la ruta `/models/coach-vip.glb` en **GLB URL** para la unidad correspondiente.
5. Abre **Flota** y selecciona la unidad para comprobar que el modelo carga y que órbita y zoom funcionan.

También se aceptan rutas `.gltf`; deja todos sus archivos de recursos relativos juntos en `public/models/`. GLB suele ser más sencillo de desplegar porque puede contener las texturas en un solo archivo.

El visor centra y escala automáticamente los modelos y usa una iluminación de estudio neutra. El nivel de detalle y realismo depende del modelo y sus materiales; el sitio no incluye actualmente modelos 3D de vehículos reales.

## Fotografías referenciales

- `../images/peru-intercity-coach.jpg`: autobús interprovincial peruano, Mmartin 18, dominio público. [Ficha y licencia](https://commons.wikimedia.org/wiki/File:EMPRESA_DE_TRANSPORTES_EXPRESO_CABANINO_S.A_ETECSA_BUSS_UI5619.JPG).
- `../images/coach-interior-seats.jpg`: interior de autobús, ZidaneHartono, CC BY-SA 4.0. [Ficha y licencia](https://commons.wikimedia.org/wiki/File:Horizons_West_Austral_Allstar_CVL2818-Passenger_Seats.jpg).

Las imágenes se identifican en la interfaz como referenciales; no representan una unidad propia de LLAMBAYEC EXPRESS.

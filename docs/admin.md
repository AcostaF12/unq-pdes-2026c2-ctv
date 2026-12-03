# Sección Administración

Guía de lo que puede hacer el rol administrador en la aplicación.

## Cómo entrar

1. Levantar el stack (`docker compose up --build -d --wait`).
2. Abrir http://localhost:8090 e iniciar sesión con:

| Usuario | Contraseña |
|---------|------------|
| `vferreyra` | `vferreyra` |

`facosta` y `adisanto` también son administradores (contraseña igual al usuario). Los carga la seed de demo (`DemoDataSeeder`, con los datos de `SeedData`), que `DataBootstrap` ejecuta al arrancar si `SEED_ENABLED` está activo.

La navegación muestra las opciones de administración solo al rol administrador. Un comprador o una agencia que intente abrir esas rutas ve "Sin permiso", y la API responde con error de autorización.

## Qué puede hacer un administrador

### Consultas de sólo lectura

Desde el panel se accede a cuatro listados paginados:

| Ruta | Información |
| --- | --- |
| `/admin/queries/users` | Usuario, nombre, rol y agencia vinculada, sin credenciales. |
| `/admin/favorites` | Comprador, paquete guardado y agencia. |
| `/admin/reviews` | Comprador, paquete, puntaje de 0 a 10 y comentario. |
| `/admin/purchases` | Comprador, paquete, agencia, fecha y precio abonado originales de la compra. |

Las pantallas y sus endpoints (`GET /admin/users`, `GET /admin/favorites`, `GET /admin/reviews` y `GET /admin/purchases`) son exclusivos de ADMIN. Las respuestas usan `content`, `page`, `size`, `totalElements` y `totalPages`. La API admite `page` desde 0 y `size` entre 1 y 100, con valores por defecto 0 y 20. No hay edición ni borrado desde estas consultas y no se consulta el servicio de vuelos.

Las compras muestran sus datos históricos aunque el paquete cambie. Las consultas incluyen registros de agencias inactivas.

### Reportes Top 5

En `/admin/reports`, desde "Ver reportes", se muestran cuatro rankings de sólo lectura. El endpoint `GET /admin/reports` también es exclusivo de ADMIN.

- Compradores con más compras: cantidad de compras por comprador.
- Agencias con más ventas: cantidad de compras vendidas por agencia.
- Destinos más vendidos: cantidad de compras por código de destino histórico, guardado al comprar. Editar el destino del paquete no mueve ventas anteriores a otro destino.
- Destinos mejor puntuados: promedio de todas las reseñas de los paquetes del destino actual. Cada reseña pesa lo mismo, incluso si el puntaje es cero. Se muestra la cantidad de reseñas que forma el promedio.

Se considera todo el historial, incluidas agencias inactivas. Cada reporte devuelve como máximo cinco filas; los grupos sin compras o sin reseñas no aparecen. La base agrupa, ordena y limita los resultados, sin cargar todo el historial ni consultar la API de vuelos.

Los empates por cantidad se resuelven por nombre de comprador/agencia y luego ID, o por código de destino. Los empates de puntaje se resuelven por cantidad de reseñas y luego código. El orden usa los promedios sin redondear; la pantalla los muestra con hasta dos decimales. Si un código de destino tiene distintos nombres históricos, se muestra el mayor nombre en orden alfabético, agrupando siempre por código. Los nombres de compradores y agencias son los actuales.

### Agencias

En `/admin/agencies` se listan las agencias y su estado. El administrador puede crear una agencia junto con su cuenta, editar su nombre, desactivarla y reactivarla. No se borran agencias.

La desactivación requiere confirmación. Bloquea el login y las solicitudes con tokens anteriores mientras la agencia esté inactiva, oculta sus paquetes del catálogo de venta y rechaza nuevas compras. Conserva las compras, favoritos y reseñas. Al reactivarla, sus cuentas y paquetes vuelven a estar disponibles; un token anterior no vencido vuelve a ser válido.

Los campos de cuenta se cargan al crear la agencia. Esta pantalla no cambia usuarios ni contraseñas de cuentas existentes.

### Hoteles

Ruta: `/admin/hotels`. Desde ahí se crea, edita y elimina sin salir del panel. Cada fila tiene "Ver ficha", que abre el hotel en el catálogo público (`/hotels/:id`).

El orden para armar una oferta es Hotel, Vuelos y Paquete. Esa secuencia está en las tres pantallas y en la navegación del panel.

### Paquetes de cualquier agencia

Ruta: `/admin/packages`. La entrada de la sección es `/admin`.

- Cargar paquetes eligiendo la agencia a la que pertenecen.
- Editar y eliminar paquetes de cualquier agencia.

### Vuelos

Ruta: `/admin/flights`.

- Cargar vuelos en `flights-service` para poder usarlos en los paquetes.
- Las agencias y los administradores eligen los vuelos de ida y de vuelta de un paquete desde un selector, en lugar de escribir identificadores.

### Operación

En `/admin/system`, desde "Ver operación", el administrador ve el instante del backend sin abrir Actuator ni Prometheus:

- Salud del backend, de su base y del servicio de vuelos.
- Circuit breaker hacia vuelos: cerrado, abierto o probando, y el porcentaje de fallos cuando hay muestras.
- Pool de conexiones (activas, libres, pendientes y tope) e hilos que atienden pedidos.
- Requests acumulados desde el arranque, errores 4xx y 5xx, promedio y los cinco endpoints con más tráfico, con su p95.
- El recorrido de una compra y de una cancelación, el p95 de `POST /purchases` y las dos suites de prueba: la corta (`npm run test:stress` y Kubernetes) y Load Tests contra la VM.
- **Negocio:** compras vigentes y canceladas, ingresos totales y de las últimas 24 horas, paquetes publicados, archivados y ocultos, compradores, agencias, hoteles, reseñas, puntaje promedio y el ranking de agencias y de destinos por ventas e ingresos. Sale de la base, así que no se pierde cuando el backend reinicia.
- **Compras y cancelaciones:** cuántos intentos hubo desde el arranque, cómo terminó cada uno (completada, sin lugar, el paquete cambió, vuelos no responde, ya estaba cancelada, el vuelo ya salió…) y el p95 de cada paso: leer el paquete, vender los asientos y guardar la compra; permisos, fecha de la ida, devolver asientos y marcar cancelada.
- **Concurrencia de la compra:** compras en curso, hilos ocupados y llamadas en cola del pool que llama a vuelos, asientos devueltos por compras que no terminaron (y los que no se pudieron devolver) y búsquedas sin resultados.
- **Últimas operaciones:** las últimas 20 compras y cancelaciones con su resultado, el tiempo de cada paso y dos enlaces por fila: la traza en Zipkin y sus líneas de log en Kibana, filtradas por `traceId`.

Todo llega en el mismo `GET /admin/system` que ya se pedía cada 5 segundos: la pantalla no suma requests. La tarjeta de Operación de `/admin` muestra compras vigentes, ingresos, compras de las últimas 24 horas y compras en curso con ese mismo pedido.

La pantalla y Prometheus se actualizan cada 5 segundos, también en la VM. Prometheus guarda solo las series que dibujan los tableros. El chequeo de vuelos se reutiliza dos segundos. Pasado ese tiempo el pedido devuelve el último resultado y la renovación corre en segundo plano, así la pantalla no espera el HTTP a vuelos. El p95 se calcula solo para los cinco endpoints que se muestran. No scrapea Prometheus y no dispara las pruebas: las corre el workflow. La observabilidad de Grafana, Kibana y Zipkin ya está armada. La cancelación queda cubierta por `PurchaseCancellationControllerTest`: la segunda vez responde 400 y cada asiento se devuelve una sola vez.

Corridas de referencia, ambas en verde:

- [Kubernetes CI](https://github.com/AcostaF12/unq-pdes-2026c2-ctv/actions/runs/45822899741): smoke y autorecuperación, todavía sin la suite corta. En este workflow esa suite corre después del smoke y antes de borrar un pod.
- [Load Tests en la VM](https://github.com/AcostaF12/unq-pdes-2026c2-ctv/actions/runs/45822461627): `catalog-load`, `login-load`, `last-seat-stress` y `catalog-spike`.

#### Métricas de dominio

Las series de negocio empiezan con `ctv_` y se ven en Grafana, en el dashboard `CTV - Negocio` (`/d/ctv-domain`), enlazado desde la pantalla y desde los otros dos dashboards.

| Serie | Qué cuenta | Etiquetas |
| --- | --- | --- |
| `ctv_purchases_total`, `ctv_cancellations_total` | Intentos de compra y de cancelación por resultado | `outcome` |
| `ctv_purchase_step_seconds`, `ctv_cancellation_step_seconds` | Tiempo de cada paso del flujo (histograma, para el p95) | `step` |
| `ctv_purchases_in_flight` | Compras entre el pedido y la respuesta | |
| `ctv_seat_compensations_total` | Asientos devueltos porque la compra no terminó | `result` (`ok`, `failed`) |
| `ctv_revenue_total`, `ctv_refunds_total` | Dinero vendido y dinero de las compras canceladas | |
| `ctv_package_searches_total` | Búsquedas de paquetes, con o sin resultados | `result` (`found`, `empty`) |
| `ctv_logins_total`, `ctv_registrations_total`, `ctv_favorites_total`, `ctv_review_score` | Uso de la cuenta, favoritos y reseñas | `outcome`, `action` |
| `ctv_business_*` | Totales leídos de la base: compras, ingresos, paquetes, usuarios, agencias, hoteles, reseñas y rankings | `status`, `state`, `role`, `agency`, `destination` |
| `executor_*{name="flight-calls"}` | Hilos activos, cola y tope del pool que llama a vuelos | |
| `ctv_seat_sales_total`, `ctv_seat_releases_total` (flights-service) | Ventas y devoluciones de asiento por resultado (`sold`, `sold_out`, `not_found`, `released`) | `outcome` |
| `ctv_flight_lock_wait_seconds` (flights-service) | Espera hasta tener el lock de la fila del vuelo: la cola de los que compran el mismo asiento | `operation` |
| `ctv_flight_seats`, `ctv_flights` (flights-service) | Capacidad y asientos libres de los vuelos que no salieron; vuelos con lugar y agotados | `kind`, `state` |

Las etiquetas son conjuntos cerrados: ninguna lleva ids de usuario, de paquete ni de compra, porque el TSDB de la VM tiene 64 MB. El detalle por operación está en la lista de últimas operaciones y en los logs: cada compra y cada cancelación escribe una línea con `flow`, `outcome`, `packageId`, `purchaseId`, `totalMs` y `steps`.

Los totales `ctv_business_*` (y el inventario de asientos en vuelos) se leen con consultas agrupadas y se guardan 15 segundos (`app.metrics.business-ttl`, `app.metrics.inventory-ttl`). Vencido ese tiempo se sirve el último valor y la relectura corre en segundo plano: ni el scrape de Prometheus ni la pantalla esperan una conexión del pool. Si nadie los lee, no hay consultas.

Trazabilidad: cada respuesta del backend lleva el encabezado `X-Trace-Id`, el mismo id que aparece en sus líneas de log y en Zipkin. Las dos ventas de asiento de una compra corren en un pool propio y siguen dentro de la traza del pedido, así una compra es una sola traza con sus dos llamadas a vuelos. Con el circuit breaker abierto la compra responde 503, igual que cuando vuelos no contesta.

Abajo hay enlaces a Grafana (3001), Kibana (5601), Zipkin (9411) y Prometheus (9090), en el mismo host desde el que se abrió la aplicación. Hace falta el perfil `monitoring`. Se pueden pisar con `VITE_GRAFANA_URL`, `VITE_KIBANA_URL`, `VITE_ZIPKIN_URL` y `VITE_PROMETHEUS_URL` al construir el frontend. En la VM, Prometheus no publica puerto.

## Verificación rápida

1. Entrar como `vferreyra` y confirmar que aparece la navegación de administración.
2. Crear un hotel, editarlo y eliminarlo.
3. Cargar un vuelo de ida y uno de vuelta.
4. Crear un paquete para la agencia Despegar usando esos vuelos y comprobar que aparece en el catálogo y en el panel de la agencia (`agency` / `agency123`).
5. Entrar como `buyer` / `buyer123` y confirmar que las rutas de administración no están disponibles.
6. En `/admin/system`, confirmar salud, circuit breaker y los enlaces a Grafana, Kibana y Zipkin.
7. Comprar un paquete como `buyer` y volver a `/admin/system`: sube Compras vigentes, aparece la compra en Últimas operaciones con sus tres pasos y el enlace Traza abre esa compra en Zipkin.

## Referencias

- Contrato de la API: Swagger en http://localhost:8080/swagger-ui/index.html.
- Guion de demo: [demo.md](demo.md).

## Usuarios, ventas y paquetes archivados

El panel agrega gestión de usuarios y vendedores, roles, estado de cuenta e historial global de ventas. `/admin/users` permite crear y editar cuentas; `/admin/queries/users` conserva la consulta sin edición. Un vendedor necesita cuenta habilitada y agencia activa. El administrador no puede deshabilitarse ni quitarse su propio rol.

El panel de paquetes permite archivar una oferta vendida y publicarla nuevamente con vuelos vigentes y lugares disponibles. Archivar conserva compras, favoritos y reseñas. Ver [seed y ciclo de vida](seed-y-ciclo-de-vida.md).


## Auditoría persistente y seguimiento

`/admin/audit` reúne las operaciones de escritura de paquetes, hoteles, vuelos, agencias, usuarios y perfiles, compras, favoritos y reseñas. El registro empieza al aplicar la migración V8: las operaciones anteriores y los cambios directos en la base no se reconstruyen. Las lecturas y los endpoints de autenticación quedan en los logs HTTP, fuera del diario de mutaciones.

En favoritos, el id auditado es el del paquete marcado, igual que en la ruta de eliminación; se combina con el usuario para seguir su historial.

Cada fila conserva usuario y rol de la solicitud, recurso e id cuando se conocen, acción, estado HTTP, resultado, duración, `requestId`, `traceId` si está disponible y una selección explícita de datos del resultado. Los estados distinguen operaciones completadas, rechazos de negocio/validación, accesos denegados y fallos técnicos. Son resultados de la solicitud HTTP; un error de respuesta no prueba por sí solo que el negocio no haya guardado cambios.

Los registros se guardan en `audit_events` y sobreviven a reinicios y a la eliminación del recurso. No hay endpoints para editarlos o borrarlos. La escritura usa una transacción separada: una operación de negocio rechazada o revertida puede quedar auditada. Si la base de auditoría falla, se registra el problema en logs sin convertir una compra ya confirmada en un aparente fallo. La pantalla avisa cuántas escrituras fallaron desde el inicio del proceso para señalar posibles huecos. Ese contador es local a cada instancia y se reinicia con ella.

### Investigar una operación

1. En Inicio, **Necesita atención** señala servicios que requieren revisión, esperas, compensaciones fallidas del proceso y ofertas ocultas por agencias inactivas. Cada aviso lleva al diagnóstico correspondiente. Los contadores acumulados describen intentos observados; no representan por sí solos incidentes todavía pendientes.
2. Abrir **Auditoría** y filtrar por recurso, usuario exacto, resultado, id de recurso, período o referencia de solicitud/traza. Los filtros quedan en la URL y se pueden compartir con otro administrador.
3. Los indicadores y las distribuciones por recurso/usuario cubren toda la búsqueda, no solo la página visible. Elegir una barra agrega ese filtro. La paginación ordena por fecha y por id, de más reciente a más antigua.
4. En **Ver seguimiento**, revisar los campos permitidos del resultado, copiar el id de solicitud o abrir el recurso, su historial, los logs o la traza. Los enlaces a Kibana usan una ventana de 15 minutos a cada lado del evento, también para operaciones antiguas. La disponibilidad de logs y spans depende de su retención y del muestreo de Zipkin.
5. **Exportar esta página** descarga un CSV con las filas visibles y fechas UTC. Las fechas de la pantalla usan la zona horaria del navegador; el filtro Hasta incluye todo ese día. La exportación neutraliza celdas que podrían ejecutarse como fórmulas en una planilla.

La auditoría inicia en modo manual y permite seguimiento cada 15 segundos. Operación permite pausar su lectura cada 5 segundos para investigar. Un fallo de actualización conserva la última lectura y muestra una advertencia con su antigüedad.

### API y correlación

`GET /admin/audit` requiere ADMIN y admite `page` (desde 0), `size` (1–100), `resource`, `actor`, `outcome`, `entityId`, `correlation`, `from` y `to`. `from` es inclusivo y `to` exclusivo, ambos instantes ISO 8601. La respuesta incluye página, resumen, Top 5 por recurso/usuario, momento de captura y fallos de escritura del proceso. Las consultas usan un mismo snapshot de lectura para mantener consistentes los totales y las filas de cada respuesta.

El backend genera `X-Request-Id` por solicitud y lo incluye en los logs estructurados junto con `traceId` y `spanId`. No reutiliza un identificador enviado por el cliente. La referencia también aparece en los mensajes de error de la pantalla para poder localizar la solicitud en la auditoría. CORS expone ambos encabezados de correlación.

El diario no almacena cuerpos de solicitudes, encabezados de autorización, contraseñas, tokens, URLs privadas de fotos ni comentarios de reseñas. El detalle es una captura permitida del resultado, no una comparación completa de todos los campos antes y después.

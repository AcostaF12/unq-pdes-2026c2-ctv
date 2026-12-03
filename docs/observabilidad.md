# Observabilidad del dominio

`npm run start:metrics` levanta la aplicación, Prometheus y Grafana. Abrir [CTV - Negocio](http://localhost:3001/d/ctv-domain) para ver actividad del rango, resultados de compra, dinero y tiempos. Las secciones de concurrencia, uso y auditoría quedan plegadas para consultar sus detalles cuando haga falta. Los rankings reúnen compras e ingresos en una tabla por agencia y otra por destino.

[CTV - Sistema y rendimiento](http://localhost:3001/d/ctv-overview) reúne los anteriores Overview y Carga: disponibilidad, tráfico, memoria, latencia, errores, conexiones y circuit breaker. Conserva la dirección de Overview y sigue como página inicial. Los archivos de `monitoring/grafana/` se provisionan automáticamente. Las tarjetas del rango usan incrementos estimados de Prometheus, que pueden mostrar fracciones; no son conteos exactos del historial.

## Qué responde cada señal

| Señal | Interpretación | Alcance |
| --- | --- | --- |
| Compras, ingresos y ticket medio vigentes | Estado comercial persistido; las cancelaciones lo reducen | Foto de la base, no facturación bruta histórica |
| Compras e ingresos 24 h | Compras hechas en las últimas 24 h que siguen vigentes | Ventana móvil de la base |
| Éxito de intentos de compra | Tickets completados / intentos observados | Eventos del servicio, no conversión de visitantes |
| Duración total p95 | Tiempo del flujo completo, con esperas y compensaciones | Histograma por flujo y resultado |
| Completadas dentro de 3 s | Compras exitosas rápidas / compras exitosas | No reemplaza la proporción de fallos |
| Búsquedas sin resultados | Búsquedas que no devolvieron ofertas / búsquedas | No identifica usuarios ni une búsquedas con compras |
| Compensaciones fallidas | Intentos fallidos de liberar asientos tras una compra incompleta | Requiere investigar; no es una lista de pendientes |
| Auditoría por recurso y resultado | Mutaciones cuyo registro de auditoría se confirmó | Resultado HTTP, con etiquetas acotadas |
| Fallos al guardar auditoría | Posibles huecos en el diario | La operación comercial puede haberse completado |
| Antigüedad del negocio | Tiempo desde la última consulta comercial exitosa | Un scrape exitoso no significa una foto nueva |

Los indicadores sin actividad o sin denominador quedan sin dato cuando corresponde. No se los transforma en cero ventas o 100% de éxito. Prometheus estima incrementos a partir de scrapes: los valores de un rango pueden ser fraccionarios y no reemplazan el historial de compras ni el diario de auditoría. Los eventos entre el arranque y el primer scrape pueden no aparecer como incremento; la auditoría persistente permite investigarlos.

## Métricas propias nuevas

- `ctv_flow_duration_seconds_{bucket,count,sum}`: histograma de compra y cancelación. `flow` admite `purchase`/`cancellation`; `result`, `completed`/`rejected`/`failed`. La finalización se cuenta una sola vez. Los percentiles totales no se obtienen sumando percentiles por paso.
- `ctv_audit_events_total{resource,outcome}`: operaciones auditadas después de confirmar la transacción del diario. Los recursos y los cuatro resultados HTTP son conjuntos cerrados.
- `ctv_audit_operation_duration_seconds_{count,sum}`: duración HTTP de operaciones registradas, sin el tiempo de persistir auditoría.
- `ctv_audit_persistence_failures_total`: fallos al guardar el diario, incluso cuando la operación respondió correctamente.
- `ctv_business_snapshot_timestamp`: fecha Unix de la última foto comercial exitosa. Si falla la actualización, conserva esa fecha.
- `ctv_business_snapshot_available`: 0 hasta obtener una foto exitosa; después 1, aunque la foto pueda envejecer.
- `ctv_business_snapshot_refresh_total{outcome}`: actualizaciones exitosas o fallidas.

Los contadores se reinician con cada proceso: las consultas usan `rate`/`increase` antes de agregar instancias. Los totales de una misma base se agregan sin sumarlos entre réplicas. La ocupación se calcula con disponibilidad y capacidad de la misma instancia. El panel de antigüedad usa la instancia con la lectura más vieja para detectar una réplica estancada. El Top 8 limita las filas visibles aunque las réplicas publiquen rankings de momentos diferentes.

No se agregan usuarios, nombres de paquetes, ids de solicitud, ids de compras ni textos libres a las etiquetas nuevas. Para investigar un caso individual usar `/admin/audit` y sus referencias a Kibana/Zipkin. Los rankings existentes conservan solo los primeros ocho nombres de agencias/destinos por lectura; con cambios a lo largo del tiempo esas etiquetas generan series históricas hasta vencer la retención.

## Alertas del negocio

Prometheus carga `monitoring/rules/ctv-domain.yml` y evalúa cada 15 segundos. Las alertas se ven en el panel de negocio y en la API/página de reglas de Prometheus. No hay destinatarios de correo o chat configurados.

| Regla | Condición |
| --- | --- |
| Auditoría incompleta | Algún fallo de persistencia en 5 minutos |
| Devolución de asiento fallida | Algún intento fallido de compensación en 5 minutos |
| Fallos técnicos de compra | Más de 10% de errores técnicos, con al menos 10 intentos en 5 minutos, sostenido 2 minutos |
| Búsquedas vacías | Más de 50% sin resultados, con al menos 20 búsquedas en 5 minutos, sostenido 5 minutos |
| Foto comercial antigua | Más de 60 segundos sin una actualización exitosa, sostenido 1 minuto |
| Foto comercial ausente | Una instancia sin foto comercial, sostenido 1 minuto |
| Métricas inaccesibles | Un target de aplicación sin scrape exitoso, sostenido 1 minuto |

Los umbrales son valores operativos iniciales. Un vuelo agotado, una oferta modificada o una cancelación repetida no entran en el numerador de fallos técnicos. Las alertas de compensación y auditoría dejan de activarse al salir el evento de su ventana; eso no demuestra que el incidente se haya resuelto.

CI valida la configuración con `promtool check config` y prueba las reglas con `monitoring/tests/ctv-domain.test.yml`: tráfico suficiente, poco tráfico, rechazos de negocio, datos frescos/antiguos y reinicios de contadores. Para aplicar cambios de configuración en un entorno existente, recrear Prometheus y Grafana; el deploy de la VM los reinicia cuando cambia `monitoring/`.

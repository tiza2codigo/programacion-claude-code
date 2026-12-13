# Recetario IA — Especificación funcional

Versión 1.4 · diciembre de 2026 (cambios respecto a versiones anteriores en la sección 9)

## 1. El problema

Decidir qué cocinar cada día, organizar la semana y hacer la lista de la compra cuesta tiempo. Además, a menudo se compra lo que ya hay en la nevera y se tira lo que no se usa. Las apps que resuelven esto suelen pedir una cuenta, subir los datos a la nube o pagar por una API de visión.

Recetario IA resuelve tres tareas sin que ningún dato salga de casa:

1. **Qué puedo cocinar con lo que tengo**: a partir de una foto de la nevera.
2. **Qué comemos esta semana**: un plan de comidas y cenas que respeta las preferencias de la casa.
3. **Qué hay que comprar**: la lista de la compra del plan, ordenada por pasillo.

## 2. Para quién es

- **Hogares que cocinan a diario** (Ana y Leo, los primeros) y quieren planificar sin esfuerzo.
- **Cualquiera que quiera usarla en su casa**: el código es público y cada hogar instala su propia copia. No hay cuentas, ni servidor central, ni datos en la nube.
- Requisito de uso: la casa tiene un ordenador que hace de **servidor de casa**. En él se ejecutan la lógica de la app, el plan y las alergias de la casa y, para la foto de la nevera, [Ollama](https://ollama.com) con un modelo de visión. La web y el móvil se conectan a él por la red local. Sin conexión con el servidor, el móvil solo puede consultar el último plan y la última lista de la compra que guardó.

Plataformas: **aplicación web** y **app móvil nativa**. En el móvil, la cámara es la forma principal de hacer la foto. La interfaz está en español y en inglés (R2). Los títulos de las recetas, los nombres de los ingredientes y los pasos se muestran como están en `data/`, en español, sea cual sea el idioma de la interfaz.

## 3. Glosario

| Término | Significado |
|---|---|
| **Catálogo** | Las recetas de `data/recipes.json` y los ingredientes de `data/ingredients.json`. La app no inventa recetas. |
| **Básicos** | Ingredientes que se dan por hechos en cualquier casa: sal (`salt`), aceite de oliva (`olive_oil`) y todo lo de la categoría `spices` (pimienta negra, pimentón, comino, orégano y canela). El agua no figura en los datos. |
| **Ingrediente presente** | Un ingrediente del catálogo que está en la lista confirmada de la nevera. No se tienen en cuenta cantidades: o está o no está. |
| **Raciones del plan** | El número de personas para el que se planifica la semana. Por defecto es 2, como en `data/meal_plan.json`. |
| **Escalar** | Ajustar una cantidad a las raciones del plan: `cantidad × raciones del plan ÷ raciones de la receta`. |
| **Receta apta para el plan** | Receta sin la etiqueta `breakfast` ni `dessert`, porque el plan solo tiene comida y cena. |
| **Servidor de casa** | El ordenador de la casa en el que se ejecuta la app. La web y el móvil se conectan a él por la red local. Guarda el plan de la casa y las alergias. |
| **Servicio de visión** | La parte del servidor de casa que analiza la foto con Ollama. Puede no estar disponible sin que deje de funcionar el resto. |
| **Plan de la casa** | El plan semanal, con sus preferencias y raciones. Hay uno por casa y lo comparten todos los dispositivos. |

## 4. Reglas generales

- **R1. Datos intocables.** La app lee `data/*.json` con su esquema y sus ids actuales. No los modifica ni corrige sus textos. Los pasos de las recetas se muestran tal cual.
- **R2. Interfaz en español y en inglés.** Todos los textos de la interfaz (menús, botones, avisos, mensajes, etiquetas, unidades, días, dificultad y categorías de la compra) existen en los dos idiomas. El idioma lo elige cada dispositivo (HU-13). El contenido del catálogo no se traduce (R1): se muestra el `title` de las recetas, el `name` de los ingredientes y los `steps` tal cual, en español, también con la interfaz en inglés. Los mensajes citados en los criterios son la versión en español; cada uno tiene su equivalente en inglés.

  | Dato | Español | Inglés |
  |---|---|---|
  | Etiquetas | `vegetarian` → Vegetariana, `vegan` → Vegana, `gluten-free` → Sin gluten, `lactose-free` → Sin lactosa, `quick` → Rápida, `high-protein` → Rica en proteína, `breakfast` → Desayuno, `dessert` → Postre | Vegetarian, Vegan, Gluten-free, Lactose-free, Quick, High protein, Breakfast, Dessert |
  | Unidades | `g` → g, `ml` → ml, `tbsp` → cda., `tsp` → cdta., `unit` → ud. | g, ml, tbsp, tsp, pc |
  | Días | `monday`…`sunday` → lunes…domingo | Monday…Sunday |
  | Dificultad | `easy` → Fácil, `medium` → Media, `hard` → Difícil | Easy, Medium, Hard |
  | Categorías | el `name` de `data/ingredients.json` | `produce` → Fruit and vegetables, `meat` → Butcher, `fish` → Fishmonger, `dairy` → Dairy and eggs, `bakery` → Bakery, `pantry` → Pantry, `spices` → Spices and seasonings |
- **R3. Formato de cantidades.** Como máximo un decimal, con el separador del idioma: coma en español y punto en inglés (523,333 g se muestra como «523,3 g» o «523.3 g»). Solo es formato de pantalla: los cálculos usan el valor exacto.
- **R4. Privacidad.** La foto solo viaja al servidor de casa configurado y, dentro de él, al servicio de visión. No se guarda en el dispositivo ni en el servidor después del análisis. Ni la app ni el servidor de casa hacen peticiones a ningún otro servicio externo.
- **R5. Sin inventario.** La lista de la nevera solo dura la sesión actual del dispositivo y no se guarda en el servidor. Cada foto empieza de cero.
- **R6. Datos de la casa.** El plan de la casa (con sus preferencias y raciones) y las alergias se guardan en el servidor de casa y son los mismos en todos los dispositivos. Si dos dispositivos los cambian, se queda el último cambio. Cada dispositivo guarda solo la dirección del servidor, el idioma de la interfaz y una copia del último plan y de la última lista de la compra que ha visto, para consultarlos sin conexión.

## 5. Historias de usuario

Cada historia tiene un identificador (`HU-xx`) y cada criterio otro (`CA-xx.y`), para poder enlazarlos con los tests. Los ejemplos usan los datos de `data/`.

### 5.1 Catálogo de recetas

#### HU-01 · Explorar el catálogo
**Como** persona que cocina, **quiero** buscar y filtrar recetas del catálogo **para** encontrar rápido algo que me apetezca y encaje con mi dieta.

- **CA-01.1** Dado el catálogo completo, cuando abro el catálogo sin filtros, entonces veo las 120 recetas con su título, tiempo, dificultad y etiquetas en el idioma de la interfaz (R2).
- **CA-01.2** Dado el catálogo, cuando escribo «arroz» en el buscador, entonces solo veo recetas cuyo título contiene «arroz», sin distinguir mayúsculas ni tildes.
- **CA-01.3** Dado el catálogo, cuando marco «Vegana» y «Sin gluten», entonces solo veo recetas que tienen **las dos** etiquetas.
- **CA-01.4** Dado el catálogo, cuando fijo un tiempo máximo de 30 minutos, entonces solo veo recetas con `time_minutes` ≤ 30.
- **CA-01.5** Dados unos filtros que no cumple ninguna receta, cuando los aplico, entonces veo el mensaje «No hay recetas con estos filtros» y una opción para quitarlos.

#### HU-02 · Ver una receta para mis raciones
**Como** persona que cocina, **quiero** ver una receta con las cantidades ajustadas a las personas que somos **para** no tener que hacer cuentas.

- **CA-02.1** Dada la receta «Guiso de pollo» (`r034`, 6 raciones, 750 g de pollo), cuando la veo para 2 raciones, entonces el pollo aparece como «250 g».
- **CA-02.2** Dada una receta, cuando la abro, entonces veo sus ingredientes con su nombre del catálogo, cantidad escalada y unidad traducida, y sus pasos en el orden de `steps`.
- **CA-02.3** Dada una receta, cuando la abro, entonces sus ingredientes básicos aparecen marcados como básicos.
- **CA-02.4** Dada una receta, cuando cambio las raciones, entonces todas las cantidades se recalculan con la fórmula de escalado.

### 5.2 Plan semanal

#### HU-03 · Generar el plan de la semana
**Como** hogar, **quiero** que la app me proponga las comidas y cenas de toda la semana según nuestras preferencias **para** no tener que decidirlo cada día.

Las preferencias son las etiquetas obligatorias (Vegetariana, Vegana, Sin gluten, Sin lactosa, Rápida, Rica en proteína), un tiempo máximo por receta y las raciones del plan.

- **CA-03.1** Dadas unas preferencias que cumplen al menos 14 recetas aptas, cuando genero el plan, entonces obtengo 7 días (de lunes a domingo) con una comida y una cena cada uno.
- **CA-03.2** Dado un plan generado, entonces sus 14 recetas son todas distintas.
- **CA-03.3** Dado un plan generado con las etiquetas «Vegetariana» y un tiempo máximo de 45 min, entonces todas sus recetas tienen la etiqueta `vegetarian` y `time_minutes` ≤ 45.
- **CA-03.4** Dado un plan generado, entonces ninguna de sus recetas tiene la etiqueta `breakfast` ni `dessert`.
- **CA-03.5** Dadas las preferencias «Vegana», «Sin gluten» y un máximo de 30 min (que solo cumplen 6 recetas aptas), cuando genero el plan, entonces no se crea ningún plan y veo un mensaje que dice cuántas recetas cumplen los filtros (6), cuántas hacen falta (14) y que puedo relajar las preferencias.
- **CA-03.6** Dado que ya tengo un plan, cuando genero uno nuevo, entonces la app me pide confirmación antes de sustituirlo.
- **CA-03.7** Dada la misma semilla y las mismas preferencias, cuando genero el plan dos veces, entonces obtengo el mismo plan. Esto permite testear el generador aunque sea aleatorio.

#### HU-04 · Cambiar una comida suelta
**Como** hogar, **quiero** cambiar una sola comida o cena del plan **para** ajustarlo sin rehacer toda la semana.

- **CA-04.1** Dado un plan, cuando pido cambiar la cena del miércoles, entonces solo cambia esa receta y las otras 13 quedan igual.
- **CA-04.2** Dado un plan, cuando cambio una comida, entonces la receta nueva cumple las preferencias del plan y no está en ningún otro hueco de la semana.
- **CA-04.3** Dado un plan, cuando cambio una comida, entonces puedo elegir entre una propuesta automática y una receta concreta de una lista con las recetas válidas para ese hueco.
- **CA-04.4** Dado un plan en el que no queda ninguna receta válida sin usar, cuando pido cambiar una comida, entonces veo el mensaje «No hay más recetas que cumplan tus preferencias» y el plan no cambia.

#### HU-05 · Conservar y compartir el plan de la casa
**Como** hogar, **quiero** que el plan sea el mismo en todos nuestros dispositivos y siga ahí al volver a abrir la app **para** consultarlo durante la semana, también en el súper.

- **CA-05.1** Dado un plan generado en un dispositivo, cuando abro la app en ese u otro dispositivo de la casa, entonces veo el mismo plan, con las mismas preferencias y raciones (R6).
- **CA-05.2** Dado el plan de ejemplo `data/meal_plan.json`, cuando lo cargo, entonces veo el lunes «Arroz con espinaca» en la comida y «Crema de champiñón» en la cena, con 2 raciones.
- **CA-05.3** Dado que el dispositivo ha visto un plan y ahora no llega al servidor de casa (por ejemplo, fuera de casa), cuando abro el plan, entonces veo el último plan guardado en el dispositivo, con un aviso de que no hay conexión y sin poder cambiarlo.
- **CA-05.4** Dado que otro dispositivo ha cambiado el plan, cuando abro el plan o vuelvo a la app, entonces veo el plan actualizado.

### 5.3 Lista de la compra

#### HU-06 · Generar la lista de la compra del plan
**Como** persona que hace la compra, **quiero** una lista con todo lo que necesita el plan, ordenada por pasillo, **para** comprar de una vez y sin dar vueltas por el súper.

Todos los criterios usan el plan de ejemplo `data/meal_plan.json` (2 raciones) y una nevera vacía.

- **CA-06.1** Dado el plan, cuando genero la lista, entonces cada ingrediente aparece una sola vez, con la suma de las cantidades escaladas de todas las recetas de la semana. Por ejemplo: patata 1350 g, caldo de verduras 2800 ml y cebolla 450 g.
- **CA-06.2** Dado el plan, cuando genero la lista, entonces los ingredientes con unidad `unit` se redondean hacia arriba **sobre el total semanal**: limón 0,5 → 1 ud., manzana 1,5 → 2 ud., ajo 3 ud. y huevo 2 ud.
- **CA-06.3** Dado el plan, cuando genero la lista, entonces los ingredientes con otras unidades (`g`, `ml`, `tbsp`, `tsp`) no se redondean a envases. Zanahoria se muestra como «523,3 g», jamón cocido como «73,3 g» y vinagre como «1 cda.».
- **CA-06.4** Dado el plan, cuando genero la lista, entonces no aparece ningún básico (ni sal, ni aceite de oliva, ni especias).
- **CA-06.5** Dado el plan, cuando genero la lista, entonces los ingredientes se agrupan por categoría según `aisle_order`, en este orden: Frutas y verduras, Carnicería, Pescadería, Lácteos y huevos y Despensa. Panadería no aparece porque el plan no usa nada de esa categoría: las categorías sin ingredientes no se muestran. Dentro de cada categoría, el orden es alfabético por nombre.
- **CA-06.6** Dado el plan, cuando cambio una comida suelta (HU-04), entonces la lista se recalcula.
- **CA-06.7** Dado el plan, cuando cambio las raciones del plan de 2 a 4, entonces todas las cantidades se recalculan y el redondeo de las unidades se vuelve a aplicar al nuevo total.
- **CA-06.8** Dado que el dispositivo ha generado una lista de la compra y ahora no llega al servidor de casa, cuando abro la lista, entonces veo la última lista guardada en el dispositivo, con un aviso de que puede no estar al día.

#### HU-07 · No comprar lo que ya hay en la nevera
**Como** persona que hace la compra, **quiero** que la lista quite lo que ya tengo en la nevera **para** no comprarlo dos veces.

- **CA-07.1** Dada una lista confirmada de la nevera en la sesión actual que incluye «huevo» y «tomate», cuando genero la lista de la compra, entonces no aparecen ni huevo ni tomate, sea cual sea la cantidad que pida el plan.
- **CA-07.2** Dado que no hay ninguna lista de la nevera confirmada en la sesión, cuando genero la lista de la compra, entonces aparecen todos los ingredientes del plan salvo los básicos.
- **CA-07.3** Dada una lista de la compra en la que se han quitado ingredientes de la nevera, entonces se indica cuántos ingredientes se han quitado por estar en la nevera.

#### HU-14 · Compartir la lista de la compra desde el móvil
**Como** persona que hace la compra, **quiero** mandar la lista desde el móvil a otra app (mensajería, notas, correo) **para** que la lleve quien vaya al súper o tenerla a mano sin abrir la app.

Solo en la app móvil. Los criterios usan la lista del plan de ejemplo `data/meal_plan.json` (2 raciones, nevera vacía).

- **CA-14.1** Dada una lista de la compra con ingredientes, cuando pulso «Compartir», entonces se abre el menú de compartir del sistema con la lista en texto y el título «Lista de la compra».
- **CA-14.2** Dado el texto compartido, entonces empieza por «Lista de la compra» y sigue con un bloque por categoría, en el mismo orden que en pantalla (CA-06.5): el nombre de la categoría y, debajo, una línea «- nombre: cantidad» por ingrediente, en el orden de la lista. Por ejemplo, «Frutas y verduras» seguido de «- ajo: 3 ud.», y «Carnicería» seguido de «- jamón cocido: 73,3 g». Los bloques se separan con una línea en blanco y las categorías sin ingredientes no aparecen.
- **CA-14.3** Dada la interfaz en inglés, cuando comparto la lista, entonces el título, las categorías y las unidades van en inglés y los números con punto decimal: «Shopping list», «Fruit and vegetables», «- zanahoria: 523.3 g», «- limón: 1 pc». Los nombres de los ingredientes siguen como en `data/` (R1, R2, R3).
- **CA-14.4** Dado que no hay conexión con el servidor de casa y se muestra la última lista guardada (CA-06.8), cuando pulso «Compartir», entonces se comparte esa lista.
- **CA-14.5** Dada una lista en la que no hace falta comprar nada, o sin plan de la casa, entonces no aparece el botón «Compartir».

### 5.4 Foto de la nevera

#### HU-08 · Conectar con el servidor de casa
**Como** hogar, **quiero** indicar a la app dónde está el servidor de casa **para** que el móvil pueda usar el catálogo, el plan y la lista de la compra y enviarle las fotos.

- **CA-08.1** Dado que en el móvil no hay servidor configurado, cuando abro la app, entonces me pide la dirección del servidor de casa antes de nada, salvo para consultar el último plan y la última lista guardados (CA-05.3, CA-06.8). En la web no se pide, porque usa el servidor desde el que se abre.
- **CA-08.2** Dada una dirección, cuando pulso «Probar conexión», entonces veo «Conectado» si el servidor responde y el servicio de visión tiene el modelo configurado, o un mensaje que distingue tres casos: «No se encuentra el servidor», «El servicio de visión no está disponible» y «El servidor no tiene el modelo de visión». En los dos últimos casos, todo salvo la foto funciona (RNF-3).
- **CA-08.3** Dada una dirección guardada, cuando reabro la app, entonces sigue configurada.

#### HU-09 · Detectar ingredientes en una foto
**Como** persona que cocina, **quiero** hacer una foto de la nevera y obtener la lista de ingredientes que hay **para** no tener que escribirla.

- **CA-09.1** Dado un servicio de visión disponible, cuando hago una foto con la cámara del móvil (o subo una imagen desde la galería o desde la web), entonces la app la envía solo al servidor de casa configurado y muestra un indicador de progreso.
- **CA-09.2** Dada la respuesta del modelo, cuando se procesa, entonces solo se muestran ingredientes que existen en `data/ingredients.json`, por su nombre del catálogo. Lo que no corresponde a ningún ingrediente del catálogo se descarta.
- **CA-09.3** Dada la respuesta del modelo, cuando incluye básicos (por ejemplo, aceite), entonces no se muestran en la lista, porque se dan por hechos.
- **CA-09.4** Dada una respuesta con el mismo ingrediente repetido, entonces aparece una sola vez.
- **CA-09.5** Dado que el análisis termina (bien o mal), entonces la foto no queda guardada ni en el dispositivo ni en el servidor.
- **CA-09.6** Dado que el servicio de visión no responde o tarda más del tiempo límite, cuando envío la foto, entonces veo un mensaje de error con las opciones «Reintentar» y «Escribir ingredientes a mano».
- **CA-09.7** Dado que el modelo no detecta ningún ingrediente del catálogo, entonces veo «No he reconocido ningún ingrediente» y paso a la pantalla de corrección con la lista vacía.

#### HU-10 · Corregir la lista detectada
**Como** persona que cocina, **quiero** revisar y corregir lo que ha detectado la foto antes de buscar recetas **para** que los errores del modelo no estropeen las propuestas.

- **CA-10.1** Dada una lista detectada, cuando quito «leche», entonces deja de aparecer y no se tiene en cuenta en la búsqueda.
- **CA-10.2** Dada una lista, cuando escribo «cala» para añadir un ingrediente, entonces se me proponen los ingredientes del catálogo cuyo nombre lo contiene (calabacín, calabaza). Solo puedo añadir ingredientes del catálogo.
- **CA-10.3** Dada una lista, cuando añado un ingrediente que ya está, entonces no se duplica.
- **CA-10.4** Dada una lista corregida, cuando pulso «Buscar recetas», entonces esa lista queda como lista confirmada de la nevera para la sesión (la usa HU-07).
- **CA-10.5** Dado que el servicio de visión no está disponible (o no quiero hacer foto), cuando elijo «Escribir ingredientes a mano», entonces llego a esta misma pantalla con la lista vacía.

#### HU-11 · Recetas con lo que hay
**Como** persona que cocina, **quiero** ver qué recetas del catálogo puedo hacer con lo que tengo **para** aprovechar lo que hay en la nevera.

- **CA-11.1** Dada una lista confirmada, entonces una receta se considera **posible** si todos sus ingredientes no básicos están presentes.
- **CA-11.2** Dada la lista confirmada {lechuga, tomate, naranja, vinagre}, cuando busco recetas, entonces «Ensalada de naranja» (`r004`) aparece entre las posibles, aunque la sal y el aceite no estén en la lista.
- **CA-11.3** Dada una lista confirmada, cuando busco recetas, entonces se muestran primero las posibles y después, en otro apartado («Te falta poco»), las que tienen 1 o 2 ingredientes no básicos ausentes. Para cada una se indica qué falta.
- **CA-11.4** Dentro de cada apartado, las recetas se ordenan por número de ingredientes ausentes (de menos a más) y, a igualdad, por tiempo (de menos a más).
- **CA-11.5** Dada una lista confirmada, cuando aplico filtros de etiquetas o de tiempo máximo, entonces los resultados los respetan igual que en HU-01.
- **CA-11.6** Dada una lista con la que ninguna receta es posible ni está a 1 o 2 ingredientes, entonces veo «Con lo que hay no sale ninguna receta del catálogo» y una opción para volver a corregir la lista.
- **CA-11.7** Dado un resultado, cuando abro una receta, entonces la veo como en HU-02, con sus ingredientes ausentes marcados.

### 5.5 Alergias

#### HU-12 · Que nunca salga lo que no puedo comer
**Como** persona con alergia, **quiero** marcar los ingredientes que no puedo comer **para** que la app no me proponga nunca una receta que los lleve.

Las alergias son de la casa: como el plan es compartido, se aplican en todos los dispositivos.

- **CA-12.1** Dado que marco «huevo» como alergia, cuando abro el catálogo sin filtros, entonces veo 95 recetas y no aparece ninguna de las 25 que llevan huevo, como «Tortilla de patata» (`r090`).
- **CA-12.2** Dada la alergia a «huevo», cuando genero el plan, entonces ninguna de sus 14 recetas lleva huevo. Cuando cambio una comida suelta (HU-04), la receta nueva tampoco lo lleva.
- **CA-12.3** Dada la alergia a «pimentón», que es un básico, cuando abro el catálogo, entonces tampoco aparecen las 11 recetas que lo llevan, como «Guiso de pollo» (`r034`). Una alergia pesa más que un básico.
- **CA-12.4** Dada la alergia a «gamba» y una nevera con gamba y arroz, cuando busco recetas, entonces «Arroz con gamba» (`r024`) no aparece, ni entre las posibles ni en «Te falta poco».
- **CA-12.5** Dadas unas alergias marcadas en un dispositivo, cuando abro la app en ese u otro dispositivo de la casa, entonces siguen marcadas (R6). A diferencia de la lista de la nevera (R5), no duran solo la sesión.

### 5.6 Idioma

#### HU-13 · Usar la app en español o en inglés
**Como** persona de la casa, **quiero** elegir si la app me habla en español o en inglés **para** entenderla en el idioma con el que me manejo mejor.

- **CA-13.1** Dado un dispositivo sin idioma elegido, cuando abro la app por primera vez, entonces la interfaz está en inglés si el idioma del dispositivo es inglés, y en español en cualquier otro caso.
- **CA-13.2** Dada la interfaz en español, cuando elijo «English» en Ajustes, entonces todos los textos de la interfaz pasan a inglés (por ejemplo, la etiqueta «Vegana» pasa a «Vegan» y el lunes del plan a «Monday»), y los títulos de las recetas, los nombres de los ingredientes y los pasos siguen como en `data/` (R1, R2).
- **CA-13.3** Dada la interfaz en inglés, cuando veo la lista de la compra del plan de ejemplo, entonces la zanahoria aparece como «523.3 g», el limón como «1 pc» y la categoría como «Fruit and vegetables» (R2, R3).
- **CA-13.4** Dado un idioma elegido en un dispositivo, cuando reabro la app, entonces sigue en ese idioma, y los demás dispositivos de la casa no cambian el suyo: el idioma es del dispositivo, no de la casa (R6).
- **CA-13.5** Dados los textos de la interfaz, entonces cada texto que existe en un idioma existe también en el otro y ninguno está vacío.

## 6. Requisitos no funcionales

- **RNF-1 Privacidad (R4).** Hay un test que verifica que, durante el análisis de una foto, la única petición de red del dispositivo sale hacia la dirección del servidor de casa configurado, y otro que verifica que, dentro del servidor, la foto solo llega al servicio de visión y a Ollama.
- **RNF-2 Sin coste.** Ninguna función depende de un servicio de pago ni de una API en la nube. No hay plan B en la nube para la visión.
- **RNF-3 Funcionamiento sin servicio de visión.** Catálogo, plan, lista de la compra y entrada manual de ingredientes funcionan aunque el servicio de visión u Ollama no estén disponibles o tarden. Sin conexión con el servidor de casa, solo se puede consultar lo guardado en el dispositivo (CA-05.3, CA-06.8).
- **RNF-4 Instalación propia.** Cualquiera puede instalar su copia siguiendo la documentación del repositorio, sin crear cuentas en ningún servicio. El servidor de casa arranca con un solo comando.
- **RNF-5 Ollama no se expone.** Ollama no es accesible desde la red de casa: solo el servicio de visión habla con él.

## 7. Fuera de alcance

- Cuentas de usuario, inicio de sesión y perfiles.
- Pagos, suscripciones y publicidad.
- Consejos de salud o nutrición: objetivos de calorías, dietas recomendadas o valoraciones nutricionales. Los campos `calories_per_serving` y `kcal_per_unit` no se usan en esta versión.
- Almacenamiento o sincronización en la nube. El plan y las alergias se comparten entre los dispositivos de la casa solo a través del servidor de casa.
- Acceso al servidor de casa desde fuera de la red local. Fuera de casa solo se consulta lo guardado en el dispositivo.
- Cambiar el plan sin conexión con el servidor de casa.
- Varias casas o varios planes en un mismo servidor.
- Cualquier API de visión o IA en la nube, incluso como alternativa.
- Recetas generadas por IA o fuera del catálogo, y recetas añadidas por el usuario.
- Estimación de cantidades en la foto (solo «está o no está»).
- Inventario persistente de la nevera o de la despensa.
- Desayunos, postres y meriendas en el plan (solo comida y cena).
- Redondeo a envases de compra (botellas, paquetes), salvo el redondeo hacia arriba de los ingredientes por unidades.
- Orden de pasillos personalizado por supermercado (se usa el `aisle_order` genérico).
- Modificar el esquema, los ids o los textos de `data/`.
- Idiomas de interfaz distintos del español y del inglés.
- Traducir el contenido del catálogo (títulos, nombres de ingredientes y pasos) a otros idiomas.
- Buscar recetas o ingredientes por nombres en inglés: la búsqueda (CA-01.2, CA-10.2) se hace sobre los textos de `data/`, en español.

## 8. Decisiones tomadas al redactar (pendientes de confirmar)

Estas interpretaciones no bloquean el trabajo, pero conviene revisarlas:

1. **Básicos**: sal, aceite de oliva y la categoría `spices`. El vinagre, la salsa de soja, el perejil y la albahaca **no** son básicos y entran en la lista de la compra.
2. **El plan excluye las recetas** con etiqueta `breakfast` o `dessert` (quedan 88 aptas de 120).
3. **Las etiquetas del plan se combinan con «y»**: una receta debe tener todas las etiquetas marcadas.
4. **El redondeo hacia arriba se aplica al total semanal** de cada ingrediente, no receta por receta.
5. **«Te falta poco»** muestra recetas a las que les faltan 1 o 2 ingredientes no básicos.
6. **Formato de cantidades** con un decimal como máximo (solo en pantalla).
7. **La lista de la nevera solo dura la sesión** y es la que se resta de la lista de la compra (HU-07).
8. **El generador de plan es reproducible con una semilla**, para poder testearlo.
9. **Si dos dispositivos cambian el plan o las alergias, se queda el último cambio** (R6). Para un hogar es suficiente y evita resolver conflictos.
10. **«Textos de la interfaz» no incluye el contenido del catálogo.** Con la interfaz en inglés, las recetas, los ingredientes y los pasos siguen en español, porque `data/` solo los tiene en español y no se puede modificar (R1).
11. **El idioma es de cada dispositivo**: por defecto el del sistema (inglés si es inglés, español en cualquier otro caso) y se cambia en Ajustes.
12. **El texto compartido va en el idioma de la interfaz del dispositivo** (HU-14), que es el del sistema salvo que se haya cambiado en Ajustes (decisión 11). No incluye el contador de ingredientes quitados por la nevera (CA-07.3) ni el aviso de lista sin conexión: solo lo que hay que comprar.

## 9. Historial de cambios

### Versión 1.4 · diciembre de 2026

Leo publica una versión de prueba: la web en GitHub Pages y la API en Render, para usar la app sin instalar el servidor de casa. El servidor de casa no cambia y sigue siendo la forma de instalarla (RNF-4). Consecuencias en la especificación, solo para la versión publicada (arquitectura D22):

- **Sección 2 y sección 7.** La versión publicada se usa desde Internet, que para el servidor de casa sigue fuera de alcance. Es pública y sin cuentas.
- **R4.** La web publicada hace peticiones a un servicio externo: la API publicada, en otra dirección. No hay foto, así que ninguna imagen sale del dispositivo.
- **R6 y decisión 9.** El plan y las alergias de la API publicada los comparten todas las personas que la usan, no solo una casa, y se pierden cuando el servicio se reinicia. Solo contienen datos de `data/`.
- **HU-09 y CA-10.5.** Sin servicio de visión, la web publicada no ofrece la foto y abre directamente la lista a mano.

### Versión 1.3 · diciembre de 2026

Se añade compartir la lista de la compra desde el móvil. Consecuencias en la especificación:

- **HU-14.** Nueva historia en la sección 5.3 (CA-14.1 a CA-14.5): botón «Compartir» en la pantalla de la compra de la app móvil, que abre el menú de compartir del sistema con la lista en texto, agrupada por categorías y en el idioma de la interfaz. No cambia la API: el texto se arma en el cliente a partir de la lista que ya devuelve, solo dando formato y traduciendo.
- **Sección 8.** Nueva decisión 12 (idioma y contenido del texto compartido).

### Versión 1.2 · diciembre de 2026

Ana añade reglas para todos los agentes en `CLAUDE.md`: la interfaz pasa a estar en español y en inglés, los nombres de código, ficheros, rutas y ramas van en inglés, cada tarea termina con sus tests en verde y los tests y ejemplos solo usan datos de `data/`, correos `@example.com` y direcciones `localhost`. Consecuencias en la especificación:

- **Ficheros.** Los documentos pasan a llamarse `docs/SPECIFICATION.md`, `docs/ARCHITECTURE.md` y `docs/TASKS.md`. Su contenido sigue en español.
- **Sección 2.** Antes: la interfaz estaba en español. Ahora: en español y en inglés; el contenido del catálogo se muestra en español en los dos casos.
- **R2.** Antes: «Español en pantalla». Ahora: «Interfaz en español y en inglés», con la traducción al inglés de etiquetas, unidades, días y dificultad, y la de las categorías de la compra (en español se usa el `name` de `data/`).
- **R3.** El separador decimal depende del idioma: coma en español, punto en inglés.
- **R6.** Cada dispositivo guarda también su idioma.
- **CA-01.1, CA-02.2 y CA-09.2.** «En español» pasa a «en el idioma de la interfaz» (etiquetas) o «su nombre del catálogo» (ingredientes).
- **HU-13.** Nueva historia para elegir el idioma (CA-13.1 a CA-13.5).
- **Sección 7.** Sale «otros idiomas distintos del español». Entran: idiomas distintos del español y del inglés, traducir el contenido del catálogo y buscar por nombres en inglés.
- **Sección 8.** Nuevas decisiones 10 (el contenido del catálogo no se traduce) y 11 (idioma por dispositivo).

### Versión 1.1 · diciembre de 2026

Ana y Leo deciden que la lógica y los datos de la casa vivan en un servidor en el ordenador de casa (el que ya tiene Ollama), con la visión como servicio aparte. Consecuencias en la especificación:

- **Sección 2 y glosario.** El «servidor de visión» pasa a ser el **servidor de casa**, con un **servicio de visión** dentro. Se añade «plan de la casa». La app necesita el servidor de casa; sin él, el móvil solo consulta lo guardado.
- **R2.** Se añade la traducción de la dificultad: Fácil, Media, Difícil.
- **R4.** La foto viaja al servidor de casa y, dentro, solo al servicio de visión.
- **R5.** La nevera sigue siendo de sesión y del dispositivo; no se guarda en el servidor.
- **R6.** Antes: el plan se guardaba en cada dispositivo, sin sincronizar. Ahora: el plan y las alergias son de la casa, se guardan en el servidor y se comparten; gana el último cambio. Cada dispositivo guarda una copia del último plan y de la última lista para consultarlos sin conexión.
- **HU-05.** CA-05.1 pasa de «el mismo dispositivo» a «ese u otro dispositivo de la casa». Nuevos CA-05.3 (plan sin conexión, solo lectura) y CA-05.4 (ver los cambios de otro dispositivo).
- **HU-06.** Nuevo CA-06.8 (última lista sin conexión, por ejemplo en el súper).
- **HU-08.** Pasa a configurar el servidor de casa. CA-08.1: en el móvil la dirección es obligatoria y en la web no hace falta. CA-08.2 distingue tres casos en lugar de dos.
- **HU-09 y HU-10.** CA-09.1, CA-09.6 y CA-10.5 hablan del servicio de visión en lugar del servidor de visión.
- **HU-12.** Las alergias son de la casa. CA-12.5 pasa de «el mismo dispositivo» a «ese u otro dispositivo de la casa».
- **RNF-1.** Se comprueba también dentro del servidor. **RNF-3** pasa a referirse al servicio de visión. **RNF-4**: el servidor arranca con un comando. Nuevo **RNF-5**: Ollama no se expone a la red de casa.
- **Sección 7.** Sale «sincronización entre dispositivos» (ahora se comparte a través del servidor de casa). Entran: acceso desde fuera de la red local, cambiar el plan sin conexión y varias casas en un servidor.
- **Sección 8.** Nueva decisión 9: gana el último cambio.

# Meta App Review — kit para volver a solicitar los permisos (dic-2026)

App: **AxiomAI Brain** (ID 1110045808187610) · Negocio 1675935893506344 · Página FB 1325916230598298 · IG `axiomaisolutions` (17841438864868032).

## 1. Por qué Meta rechazó (solicitud del 17-oct-2026)

| Permiso | Motivo de Meta | Qué significa |
|---|---|---|
| pages_show_list, pages_manage_metadata, pages_messaging | «La captura de video no coincide con los detalles del caso de uso» / *screencast is unclear* | El video no mostraba el recorrido completo: inicio de sesión con Facebook desde cero → dar el permiso → usar la función. La interfaz estaba en español y sin subtítulos que expliquen los botones. |
| instagram_business_manage_messages | Igual: video poco claro | Hay que mostrar el inicio de sesión **de Instagram** (no el de Facebook), el mensaje enviado desde el CRM y cómo llega a la app de Instagram. |
| instagram_business_basic | «Detalles de caso de uso no permitido» | No se explicó para qué se usa. Solo sirve para leer el **usuario y el ID** de la cuenta de IG; hay que enseñarlo en pantalla y decir que es requisito de `instagram_business_manage_messages`. |

Cambios en el código hechos para la nueva grabación (rama `claude/meta-app-review`):
- `/conectar/meta` ahora en **inglés** (con enlace «Español»), explica cada permiso con su nombre y, al volver de Facebook, muestra **«✓ Connected: <página>»** con el botón «Step 2: Open the Customer Inbox». Antes volvía a la misma pantalla sin confirmar nada.
- Nueva página **`/data-deletion`** (instrucciones para borrar datos), que Meta pide en *App settings → Basic → Data deletion instructions URL*.
- Sin el widget BrainBot (en español) en esas páginas.
- Corregido: `return_to` aceptaba `//otro-sitio` (redirección abierta después del login).

## 2. Antes de grabar: ¿hace falta la revisión?

Según la documentación de Meta (Messenger Platform overview y Access Levels):
- *«Not required if you only send and receive messages for your own Facebook Page.»*
- *«if your app will only be used by app users who have the role on the app itself, App Review is not required.»*
- Para Instagram, los webhooks solo llegan si la app está **Live**; sin revisión aprobada solo llegan de personas con rol en la app.

**Camino A — solo para AxiomAI (y clientes a los que se les da rol):** publicar la app con *Standard Access*. Requisitos: la cuenta personal del dueño con rol en la app (Admin/Developer/Tester) y en la página / cuenta de IG.
- Pendiente de comprobar en el panel: si el botón **Publicar** está activo (en noviembre estaba desactivado) y qué solicitud está «in review» ahora mismo (la pantalla de la solicitud del 17-oct dice *«Your app's latest request is in review»*).
- Limitación: con *Standard Access* Axira **solo contesta a personas con rol** en la app. Para que conteste a cualquier cliente que escriba hace falta *Advanced Access* → revisión.

**Camino B — para que Axira conteste a cualquier persona (o para vender el CRM a otros negocios):** *Advanced Access* = App Review + **verificación del negocio**. Si el CRM lo van a conectar otros negocios, además **Access Verification (Tech Provider)** en *App Dashboard → Settings → Basic → Verifications*.

## 3. Reglas de Meta para los videos (screen recordings)

- **Un video por permiso.** No un solo video para todo.
- **Empezar con la sesión cerrada** y grabar todo el inicio de sesión hasta quedar dentro.
- Mostrar: el botón de inicio de sesión → la ventana de Meta pidiendo el permiso → **Allow** → la función funcionando en la app.
- **Interfaz en inglés**: el CRM, la ventana de Facebook/Instagram (cambiar el idioma de la cuenta de Facebook a English antes de grabar) y el navegador.
- **Sin audio** (no lo escuchan). En su lugar, **subtítulos en inglés** en cada paso que expliquen qué pasa y qué hace cada botón.
- 1080p, pantalla de 1440 px de ancho o menos, cursor grande, solo la ventana de la app. No grabar la pantalla con un teléfono.
- Usar la **misma app** que se envía (AxiomAI Brain) y la URL real (`https://www.axiomaisolutions.org`).
- Meta prueba con **sus propias cuentas**: no poner la contraseña personal de Facebook en las instrucciones.
- Cada permiso necesita **video + texto**. Un video sin descripción, o una descripción vaga, se rechaza.
- Pedir **solo** los permisos que se usan y se enseñan.

Herramientas gratis para grabar y poner subtítulos: OBS (grabar) + iMovie / Clipchamp / CapCut (subtítulos).

## 4. Plan: dos solicitudes separadas

Así un problema en Instagram no tumba Messenger (Meta solo deja una solicitud en revisión a la vez: primero Messenger, luego Instagram).

### Solicitud 1 — Messenger
Permisos: `pages_show_list`, `pages_manage_metadata`, `pages_messaging` (+ `business_management` solo si el formulario lo agrega como dependencia). No pedir `pages_read_engagement` a menos que se use `/conversations`.

**Video 1 – pages_show_list**
1. *(caption)* "Logged out. The business owner opens the AxiomAI CRM to connect the business Facebook Page."
2. Abrir `https://www.axiomaisolutions.org/conectar/meta` → *(caption)* "This page explains each permission we request."
3. Pulsar **Continue with Facebook** → ventana de Meta → *(caption)* "Facebook Login: the owner logs in and sees the permissions requested."
4. En la ventana, mostrar la **lista de páginas** → elegir *AxiomAI Solutions* → **Continue/Allow** → *(caption)* "pages_show_list: the app lists the Pages this person manages so they can pick one."
5. Vuelve a la app con **✓ Connected: AxiomAI Solutions** → *(caption)* "Only the selected Page is saved."

**Video 2 – pages_manage_metadata**
1–4. Mismo inicio de sesión (se puede cortar y unir, pero debe verse completo).
5. Pantalla **✓ Connected** → *(caption)* "pages_manage_metadata: the app subscribes the Page to message webhooks (subscribed_apps). We do not change other Page settings."
6. Desde **otra cuenta** de Facebook (en otra ventana, messenger.com) escribir a la página → pulsar **Step 2: Open the Customer Inbox** → el mensaje aparece → *(caption)* "The webhook delivered the customer's message to the CRM inbox."

**Video 3 – pages_messaging**
1–4. Mismo inicio de sesión.
5. Cliente escribe por messenger.com → aparece en **Customer Inbox** (`/prospectos/meta-inbox`).
6. *(caption)* "Axira, the business's AI assistant, answers automatically and identifies itself as a virtual assistant (within Meta's 24-hour window)." → mostrar la respuesta en messenger.com.
7. Escribir una respuesta manual en **Reply to the customer** → **Send** → se ve llegar en messenger.com → *(caption)* "The business can also reply manually."
8. Mostrar el interruptor de Messenger en el CRM (APAGADO/ENCENDIDO) → *(caption)* "The business can pause automatic replies at any time."

### Solicitud 2 — Instagram (cuando Messenger esté aprobado)
Permisos: `instagram_business_basic` + `instagram_business_manage_messages`. Flujo: **Instagram Login** (Business Login for Instagram), no Facebook Login.
- **Ya está en el CRM (rama `claude/instagram-login`):** página `https://www.axiomaisolutions.org/conectar/instagram` con el botón «Continue with Instagram». Usa Business Login for Instagram (`instagram.com/oauth/authorize`, los dos permisos) y al volver muestra **«✓ Connected: @axiomaisolutions · Instagram user ID 1784…»**. Solo acepta la cuenta configurada (`META_INSTAGRAM_ACCOUNT_ID`) y solo si se aprobaron los dos permisos; si no, no cambia nada. Guarda el token donde ya lo lee el sistema (la renovación diaria lo sigue renovando) y suscribe la cuenta a `messages`. Desde Preview no guarda nada.
- **Antes de usarlo (el dueño):**
  1. En Vercel, la variable `INSTAGRAM_APP_SECRET` (clave secreta de la app de Instagram «AxiomAI Brain-IG», no la de la app de Meta), Sensitive, Production. Si ya existe, no se toca.
  2. En Meta → AxiomAI Brain → Casos de uso → Instagram → «Configuración de la API con inicio de sesión de Instagram» → **3. Configurar el inicio de sesión de empresa de Instagram** → «Configuración del inicio de sesión» → URI de redireccionamiento de OAuth: `https://axiomaisolutions.org/api/instagram/oauth/callback` (sin www, igual que `AXIOMOS_APP_URL`) → Guardar.
  3. Abrir `/conectar/instagram`, conectar con la cuenta @axiomaisolutions y comprobar que sale la tarjeta verde. **Ojo:** reemplaza el token de IG guardado por uno nuevo de la misma cuenta (es lo esperado).
- **Video 4 – instagram_business_basic:** sesión cerrada en Instagram → abrir `/conectar/instagram` → «Continue with Instagram» → ventana de Instagram → Allow → la app muestra **@usuario e ID** → *(caption)* "We read only the username and ID to show which account is connected and to route incoming messages to this business."
- **Video 5 – instagram_business_manage_messages:** inicio de sesión → cliente escribe por DM desde la app de Instagram → aparece en el inbox → respuesta (Axira y manual) → se ve en la app de Instagram. Meta pide además generar el cURL en *App Dashboard → Instagram → API Integration Helper*.

## 5. Textos en inglés para pegar («How will your app use this permission?»)

**pages_show_list**
> AxiomAI Brain is a CRM for small businesses. After the business owner logs in with Facebook Login on https://www.axiomaisolutions.org/conectar/meta, we use pages_show_list to display the Pages they manage so they can choose which Page to connect to their CRM inbox. We only store the selected Page's ID, name and Page access token (encrypted).

**pages_manage_metadata**
> We use pages_manage_metadata only to subscribe the selected Page to our app's webhooks (POST /{page-id}/subscribed_apps, field "messages"), so incoming Messenger messages are delivered to our server and shown in the business's CRM inbox. We do not change any other Page settings.

**pages_messaging**
> Customers message the business's Facebook Page. We receive these messages via webhook and show them in the CRM inbox. The business can reply manually from the inbox, or let its AI assistant "Axira" reply automatically within the 24-hour standard messaging window. Axira introduces itself as a virtual assistant, and the business can pause automatic replies per channel at any time. We never send promotional or unsolicited messages.

**business_management** (solo si lo pide el formulario)
> Required by Facebook Login so the business owner can select the Page owned by their business portfolio during onboarding. We do not read or modify other business assets.

**instagram_business_basic**
> After the business connects its Instagram professional account with Business Login for Instagram, we read the account's username and Instagram user ID. The ID is required to match incoming messaging webhooks to the correct business and to send replies from the right account; the username is shown in the CRM so the owner can confirm which account is connected. This permission is also a required dependency of instagram_business_manage_messages.

**instagram_business_manage_messages**
> Customers send Direct Messages to the business's Instagram professional account. We receive them via webhook, show them in the CRM inbox, and let the business respond manually or through its AI assistant "Axira" (introduced as a virtual assistant, within the 24-hour window, pausable per channel). This is a third-party CRM tool to view, manage and respond to messages, which is the permission's allowed usage.

**Nota para todos (tokens / server-to-server)**
> Tokens are obtained through user login (Facebook Login for the Page; Instagram Login for Instagram), not a system user. After a webhook arrives, replies are sent server-to-server from our backend with the stored Page/Instagram token.

## 6. Instrucciones para el revisor (en inglés)

> 1. Open https://www.axiomaisolutions.org/conectar/meta and click "Continue with Facebook" to see the login and the permissions requested.
> 2. To test messaging, send a message from your test Facebook account to the Page "AxiomAI Solutions" (https://m.me/1325916230598298). Within about 10 seconds you will receive an automatic reply from Axira, the business's virtual assistant, in Messenger.
> 3. The CRM inbox where the business reads and answers these messages is shown in the screen recordings. It is a private tool for the business; testing from Messenger is enough to verify the permissions.

(Si Meta pide entrar al CRM, se le da un acceso de revisor aparte; nunca la cuenta personal ni el PIN real.)

## 7. Lista antes de pulsar «Enviar»
- [ ] Verificación del negocio completa (*Business settings → Security center*).
- [ ] *App settings → Basic*: Privacy Policy URL `https://www.axiomaisolutions.org/privacy`, Terms `…/terms`, **Data deletion instructions URL `…/data-deletion`**, ícono 1024×1024, categoría, correo de contacto.
- [ ] Al menos **una llamada exitosa** a la API con cada permiso (Meta lo exige para *Advanced Access*).
- [ ] Idioma de Facebook en English durante la grabación.
- [ ] Un video por permiso, sin audio, con subtítulos en inglés, 1080p.
- [ ] Texto en inglés para cada permiso (sección 5) y las instrucciones (sección 6).
- [ ] La sección «Uso permitido» marcada en cada permiso (si sale sin marcar después de editar, volver a pasar con **Next**).
- [ ] El dueño pulsa **Submit** él mismo.

## Fuentes (Meta, developers.facebook.com)
Screen recordings: /docs/app-review/submission-guide/screen-recordings · Common mistakes: /docs/app-review/submission-guide/common-mistakes · Permissions: /docs/permissions · Access levels: /docs/graph-api/overview/access-levels · Messenger overview: /documentation/business-messaging/messenger-platform/overview · Messenger policy: /documentation/business-messaging/messenger-platform/policy · Instagram App Review: /documentation/instagram-platform/app-review · Instagram webhooks: /documentation/instagram-platform/webhooks · Access verification: /documentation/development/release/access-verification.
Nota: estas citas se tomaron de los extractos de búsqueda de esas páginas (el acceso directo a developers.facebook.com está bloqueado en esta sesión). Conviene confirmar el texto en vivo antes de enviar.

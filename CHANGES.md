## Changes in version 0.3.1 (in development)

### Enhancements

- Standalone apps with a configured service use a dedicated login dialog. (#118)

### Fixes

- Process forms show inline errors as you edit each field. Run also reveals
  errors in untouched fields. (#120)
- Process input tabs remain selectable when `oneOf` or `anyOf` options share
  a type or default value, including text, date, and date-time options.
  (#117, [eozilla #266](https://github.com/eo-tools/eozilla/issues/266))
- Deselected process outputs are now omitted from Cuiman-launched execution
  requests instead of being sent as `null`, avoiding HTTP 422 responses.
  (#115, [eozilla #264](https://github.com/eo-tools/eozilla/issues/264))
- Cuiman-launched apps now reject changes to the authenticated proxy URL or
  browser authentication settings, including during connection-error recovery.
  Actionable errors explain how to restore the proxy connection instead of
  allowing direct service requests that could cause CORS or authentication errors.
  Related to [eozilla #258](https://github.com/eo-tools/eozilla/issues/258).
- Process inputs with `maxOccurs: 1` now retain their declared schema instead
  of being wrapped in an extra array. This preserves scalar values and
  array-valued inputs when submitting process requests. (#110)
- Process inputs with `minOccurs > 1` are now marked as required, so requests
  that omit mandatory repeated inputs are rejected locally. (#111)
- Process inputs declared as four-number arrays with `format: bbox` now use
  the bounding-box map editor when no widget is specified. (#114)

### Other Changes

- Added `./github/CODEOWNERS` file.


## Changes in version 0.3.0

### Enhancements

- Branding (title, favicon, and header icon) and standalone service settings now
  load from `config.json` without rebuilding, replacing the corresponding
  `VITE_*` settings from `.env`. 
  If launched by Cuiman, use server-provided branding and retain their authenticated 
  service proxy. (#69, #73)
- Set `branding.iconPosition` to `"before"` or `"after"` in `config.json` to
  choose the header icon's position relative to the title. The default is
  `"after"`, for both emoji and image icons.
- Redesigned job details with Results, Request, and Info tabs, clearer result
  previews, and consistent Copy and Expand actions. Invalid output links and
  failed media previews now show error feedback.

### Fixes

- Token, API-key, and Basic service connections now reject missing or blank
  credentials before contacting the API, avoiding misleading connection success
  when the landing page is public. (#104)
- Plain OAuth2 sessions and pending sign-in callbacks are now bound to their
  service connection, preventing tokens from being reused for another API or
  authentication configuration. Existing unbound sessions require a new sign-in.
  (#103)

### Other Changes

- Output values now use `highlight.js` syntax highlighting and Mantine's
  expandable JSON viewer. Updated Mantine to 9.7.2.


## Changes in version 0.2.1

- Geometry process inputs that used the map editor (`x-ui-widget: map`)
  failed to render the map in dark mode as of a missing Carto API key. Therefore,
  the map editor now use the default OpenStreetMap (OSM) map in both light and 
  dark mode, with a dark-mode filter applied only to the basemap.


## Changes in version 0.2.0

### Enhancements

- Submitted process requests are retained per service in the browser's localStorage.
  The archive is capped at 500 requests or 2 MiB and evicts the oldest requests
  first. Jobs created in the app expose the complete read-only request, which can
  be copied to the clipboard. Its inputs and outputs can also be restored to the
  process editor without automatically executing it. (#85)
- When generating titles for input fields without a title set, we skip a
  prefix `x-` from the input's name before converting it. (#74)
- Cuiman-launched apps now exchange a short-lived, single-use `launch` code
  for an HttpOnly session at the Cuiman app server, then use its same-origin
  processing-service proxy. The initial URL does not carry timestamp or
  WebSocket parameters; after the exchange it retains only the non-sensitive
  `cuiman=1` marker so the Cuiman provider is restored on reload. The app
  derives its WebSocket endpoint from the browser-visible URL, including
  Jupyter Server Proxy path prefixes. Credentials and service configuration
  are never included in the app URL or browser storage. Cuiman manages
  sign-out in this mode. This is a breaking protocol change: the legacy
  `service` query parameter is no longer supported. (#80)

### Fixes

- Form fields with an explicitly empty title no longer leave an empty label
  row or extra spacing above the control. (#88)

- Service provider metadata now uses the `test` and `dedicated` types instead
  of `testing` and `system`. (#77)

- Custom Service now treats **Login** as Cuiman's proprietary
  username/password login endpoint: it exchanges the credentials for an access
  token before making API requests. OAuth2 remains the browser-based flow.

- Custom Service now recognizes the renamed Cuiman service options:
  `loginUrl`, `tokenUrl`, `grantType`, `accessToken`, and
  `accessTokenHeader`. It applies supplied Basic, access-token, and API-key
  credentials to service requests, and uses a supplied OAuth2 access token
  without starting a browser authorization-code flow.

- Map process inputs now zoom to the current polygon or bbox when an
  existing value is loaded, so saved geometry is visible immediately.

## Changes in version 0.1.1

### Enhancements

- The Custom Service provider now supports no authentication, manually supplied
  token authentication (Bearer or a custom header), and browser-based Login or
  OAuth2 authentication.
- Browser authentication supports OAuth 2.0 Authorization Code with PKCE and
  OpenID Connect discovery. Access tokens are refreshed automatically when a
  refresh token is available.
- Custom Service authentication forms now show only fields relevant to the
  chosen method and prevent sign-in until the required fields are supplied.
- The app title, favicon, and header icon are now configurable via the
  `VITE_APP_TITLE`, `VITE_APP_FAVICON`, and `VITE_APP_ICON` env vars, and
  the Custom Service form's default API URL, authentication type, client ID,
  authorization server URL, and OAuth2 protocol via `VITE_DEFAULT_SERVICE_*`
  env vars. Downstream consumers (e.g. S2GOS) can build a rebranded bundle
  with their own `.env.<mode>` file and `vite build --mode <mode>`.


### Fixes

- Custom-service passwords, API keys, client secrets, and tokens are kept in
  browser session storage instead of local storage. They remain available after
  a reload in the same tab, but must be entered again in a new browser session.
- Generated string inputs now report `minLength` validation errors, and invalid
  process inputs are rejected locally before execution. (eo-tools/eozilla#105)
- Nullable fields with a `default` value of `null` can now be enabled and
  initialized with a suitable non-null value. (#62)
- The app can now be served from dynamic base paths, such as those used by
  Jupyter Server Proxy, without failing to load its static assets. (#58)
- Service requests to loopback URLs can now be routed through a configured
  browser-visible proxy, enabling remote Jupyter deployments to reach local
  API endpoints. (#58)

## Changes in version 0.1.0

Initial version used in Eozilla 0.2.x.

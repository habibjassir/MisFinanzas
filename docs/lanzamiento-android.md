# Guía de lanzamiento en Google Play Store

Esta guía describe los pasos necesarios para generar un **Android App Bundle (`.aab`) firmado** desde GitHub Actions y publicarlo en Google Play Console sin compilar binarios localmente ni subir llaves privadas al repositorio.

## 1. Generar la llave de firma (`upload-keystore.jks`)

Ejecuta este comando en tu equipo (en una carpeta segura **fuera** del repositorio; los archivos `*.jks` y `*.keystore` también están excluidos en `.gitignore`):

```bash
keytool -genkeypair -v \
  -keystore upload-keystore.jks \
  -alias misfinanzas-upload \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```

> Guarda una copia de seguridad cifrada de `upload-keystore.jks`, del alias y de ambas contraseñas. Sin esa llave no se podrán firmar actualizaciones futuras (salvo solicitando un restablecimiento de *upload key* en Play Console).

## 2. Configurar los 4 secretos en GitHub Actions

Codifica el archivo en Base64 sin saltos de línea:

- **PowerShell (Windows):**
  ```powershell
  [Convert]::ToBase64String([IO.File]::ReadAllBytes("ruta\a\upload-keystore.jks")) | Set-Clipboard
  ```
- **macOS / Linux:**
  ```bash
  base64 -w 0 upload-keystore.jks
  ```

En GitHub → **Settings → Secrets and variables → Actions → Repository secrets**, crea:

| Secreto | Valor |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Contenido Base64 de `upload-keystore.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | Contraseña del keystore |
| `ANDROID_KEY_ALIAS` | Alias de la llave (por ejemplo `misfinanzas-upload`) |
| `ANDROID_KEY_PASSWORD` | Contraseña de la llave |

## 3. Generar el artefacto `.aab` firmado

1. En GitHub → **Actions → Android Build (Capacitor) → Run workflow**.
2. Selecciona la rama (`main` para lanzamientos), `build_type = release-aab` y opcionalmente `version_code` (si lo dejas vacío se usa automáticamente `github.run_number`).
3. El flujo:
   - Ejecuta `typecheck`, pruebas y compilación PWA (inyectando `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` si existen como *Repository variables*).
   - Aplica `versionCode`, `versionName` (tomado de `package.json`), íconos adaptativos y pantallas de inicio desde `assets/android/res/`.
   - Falla de forma explícita si falta alguno de los 4 secretos de firma.
   - Sube el artefacto `misfinanzas-release-aab` (`app-release.aab`).

## 4. Requisitos en Google Play Console

- **Identificador de aplicación (`applicationId`):** `app.misfinanzas.personal` (inmutable tras publicar la primera versión).
- **Nombre visible:** `MisFinanzas`.
- **Política de privacidad:** URL pública desplegada en Cloudflare Workers: `https://<tu-subdominio>.workers.dev/privacy.html`.
- **URL de eliminación de cuenta:** `https://<tu-subdominio>.workers.dev/privacy.html#delete-account` (respaldada por la migración `supabase/migrations/0003_delete_account_rpc.sql` y la acción dentro de **Ajustes → Sincronización en la nube → Eliminar cuenta en la nube**).
- **Material gráfico listo en `assets/play-store/`:**
  - Ícono de tienda: `assets/play-store/icon-512.png` (`512×512` PNG).
  - Gráfico de función: `assets/play-store/feature-graphic-1024x500.png` (`1024×500` PNG).
  - Capturas móviles: tomar al menos 2 capturas de pantalla (`9:16`) de **Inicio**, **Cuentas**, **Presupuesto** y **Gráficos**.
- **Seguridad de datos (Data Safety):**
  - Declarar que los datos financieros y el correo electrónico solo se recopilan si se activa la sincronización opcional en la nube.
  - Indicar cifrado en tránsito (HTTPS), ausencia de publicidad/rastreadores y disponibilidad de eliminación de cuenta desde la app.
- **Prueba cerrada obligatoria (cuentas personales nuevas):** Google exige completar una prueba cerrada con al menos **12 evaluadores durante 14 días continuos** antes de habilitar el acceso a producción.

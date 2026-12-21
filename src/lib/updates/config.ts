import { TUKICHEF_APP_NAME, TUKICHEF_VERSION, TUKICHEF_VERSION_CODE } from '@/lib/appVersion'
import { getCentralApiBaseUrl } from '@/services/api'

/** Producto en la central (app_releases.product). */
export const UPDATE_PRODUCT = 'tukichef'
/** Nombre que se muestra al usuario. */
export const UPDATE_APP_NAME = TUKICHEF_APP_NAME
/** Versión instalada (la misma que muestra AppVersionBadge). */
export const CURRENT_APP_VERSION = TUKICHEF_VERSION
/** versionCode instalado según el manifiesto (respaldo de App.getInfo en Android). */
export const CURRENT_APP_VERSION_CODE = TUKICHEF_VERSION_CODE
/** Origen de la API central (la misma que usa la app para vincular la empresa por RUC). */
export const getUpdatesApiOrigin = (): string => getCentralApiBaseUrl()

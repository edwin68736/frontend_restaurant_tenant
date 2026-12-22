import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { AuthProvider } from '@/contexts/AuthContext'
import { BranchProvider } from '@/contexts/BranchContext'
import { BranchCheckoutSeriesProvider } from '@/contexts/BranchCheckoutSeriesContext'
import { CashSessionProvider } from '@/contexts/CashSessionContext'
import { BackendConnectivityProvider } from '@/contexts/BackendConnectivityContext'
import { FeatureProvider } from '@/contexts/FeatureContext'
import { UpdateNoticeHost } from '@/lib/updates/UpdateNotice'
import { NativeShellProvider } from '@/providers/NativeShellProvider'
import { TenantBindingProvider } from '@/contexts/TenantBindingContext'
import './index.css'
import App from './App'

/** HashRouter: rutas estables en Tauri (file://) y Capacitor (WebView local). */
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NativeShellProvider>
      <TenantBindingProvider>
      <HashRouter>
        <AuthProvider>
          <FeatureProvider>
            <BranchProvider>
              <BranchCheckoutSeriesProvider>
                <BackendConnectivityProvider>
                  <CashSessionProvider>
                    <App />
                    <UpdateNoticeHost />
                  </CashSessionProvider>
                </BackendConnectivityProvider>
              </BranchCheckoutSeriesProvider>
            </BranchProvider>
          </FeatureProvider>
        </AuthProvider>
      </HashRouter>
      </TenantBindingProvider>
    </NativeShellProvider>
  </StrictMode>,
)

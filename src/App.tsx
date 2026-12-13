import type { ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { useAuth } from './auth/useAuth'
import { AdminSpace } from './pages/admin/AdminSpace'
import { GovSpace } from './pages/gov/GovSpace'
import { GrowthSpace } from './pages/growth/GrowthSpace'
import { HubPage } from './pages/HubPage'
import { LoginPage } from './pages/LoginPage'
import { MePage } from './pages/MePage'
import { StockSpace } from './pages/stock/StockSpace'

/** 로그인해야 들어올 수 있는 화면 */
function RequireLogin({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  if (session === undefined) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-gov-light">
        <div className="animate-bounce text-4xl">🏛️</div>
        <p className="font-bold text-gov-blue">학민 2027 불러오는 중…</p>
      </div>
    )
  }
  if (!session) return <Navigate to="/login" replace />
  return <>{children}</>
}

// GitHub Pages는 서버가 없어서 새로고침 시 경로를 못 찾는다. 그래서 # 주소(HashRouter)를 쓴다.
export default function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<RequireLogin><HubPage /></RequireLogin>} />
          <Route path="/gov/:tab?" element={<RequireLogin><GovSpace /></RequireLogin>} />
          <Route path="/stock/:tab?" element={<RequireLogin><StockSpace /></RequireLogin>} />
          <Route path="/growth" element={<RequireLogin><GrowthSpace /></RequireLogin>} />
          <Route path="/me" element={<RequireLogin><MePage /></RequireLogin>} />
          <Route path="/admin/:tab?" element={<RequireLogin><AdminSpace /></RequireLogin>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </AuthProvider>
  )
}

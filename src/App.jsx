import React, { useEffect } from 'react'
import { BrowserRouter as Router, Routes, Route, Outlet } from 'react-router-dom'
import './App.css'
import { initPush } from './push'
import Login from './components/Login'
import Register from './components/Register'
import Home from './components/Home'
import Members from './components/Members'
import WorshipServices from './components/WorshipServices'
import Cells from './components/Cells'
import Contributions from './components/Contributions'
import Announcements from './components/Announcements'
import Profile from './components/Profile'
import Events from './components/Events'
import AdminPanel from './components/AdminPanel'
import Dashboard from './components/Dashboard'
import EBD from './components/EBD'
import PrayerRequests from './components/PrayerRequests'
import Studies from './components/Studies'
import VerseOfDay from './components/VerseOfDay'
import BottomNav from './components/BottomNav'
import Donations from './components/Donations'
import Jobs from './components/Jobs'
import ChurchSettings from './components/ChurchSettings'
import { fetchAppSettings, applyHeaderBg, applyFooterBg } from './settings'

/* Telas logadas: conteúdo + menu inferior fixo em todas */
function AppLayout() {
  /* Push: registra SW e salva inscrição do usuário logado */
  useEffect(() => {
    initPush()
    /* Cor do cabeçalho e do rodapé definidas no Painel de Controle */
    fetchAppSettings().then((s) => {
      applyHeaderBg(s.header_bg)
      applyFooterBg(s.footer_bg)
    })
  }, [])

  return (
    <>
      <Outlet />
      <BottomNav />
    </>
  )
}

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/auth/callback" element={<></>} />
        <Route element={<AppLayout />}>
          <Route path="/home" element={<Home />} />
          <Route path="/donations" element={<Donations />} />
         
          <Route path="/cults" element={<WorshipServices />} />
          <Route path="/admin/cults" element={<WorshipServices adminView />} />
          <Route path="/prayer" element={<PrayerRequests />} />
          <Route path="/admin/prayer" element={<PrayerRequests adminView />} />
          <Route path="/studies" element={<Studies />} />
          <Route path="/admin/studies" element={<Studies adminView />} />
          <Route path="/admin/verses" element={<VerseOfDay />} />
          <Route path="/members" element={<Members />} />
          <Route path="/cells" element={<Cells />} />
          <Route path="/admin/cells" element={<Cells adminView />} />
          <Route path="/contributions" element={<Contributions />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/events" element={<Events />} />
          <Route path="/admin/events" element={<Events adminView />} />
          <Route path="/admin" element={<AdminPanel />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/ebd" element={<EBD />} />
          <Route path="/announcements" element={<Announcements />} />
          <Route path="/admin/announcements" element={<Announcements adminView />} />
          <Route path="/vagas" element={<Jobs />} />
          <Route path="/admin/church" element={<ChurchSettings />} />
        </Route>
      </Routes>
    </Router>
  )
}

export default App
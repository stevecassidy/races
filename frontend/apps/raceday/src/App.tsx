import React from 'react'
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from 'react-router-dom'
import { ThemeProvider } from '@mui/material/styles'
import { Box } from '@mui/material'
import CssBaseline from '@mui/material/CssBaseline'
import theme from './theme'
import { AuthProvider } from './context/AuthContext'
import { RaceProvider } from './context/RaceContext'
import { RiderProvider } from './context/RiderContext'
import { ClubProvider } from './context/ClubContext'
import { EntryProvider } from './context/EntryContext'
import { useAuth } from './hooks/useContexts'
import HeaderComponent from './components/HeaderComponent'
import ActionSidebar from './components/ActionSidebar'
import LoginPage from './pages/LoginPage'
import RaceChooserPage from './pages/RaceChooserPage'
import RaceEntryPage from './pages/RaceEntryPage'
import ResultsPage from './pages/ResultsPage'
import './App.css'

const AppRoutes: React.FC = () => {
  const { isAuthenticated } = useAuth()

  const routes = (
    <Routes>
      {/* Public routes */}
      <Route path="/login" element={<LoginPage />} />

      {/* Protected routes */}
      <Route
        path="/"
        element={
          isAuthenticated ? (
            <RaceChooserPage />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route
        path="/entries"
        element={
          isAuthenticated ? <RaceEntryPage /> : <Navigate to="/login" replace />
        }
      />
      <Route
        path="/races"
        element={
          isAuthenticated ? (
            <RaceChooserPage />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route
        path="/results"
        element={
          isAuthenticated ? <ResultsPage /> : <Navigate to="/login" replace />
        }
      />

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )

  return (
    <>
      {isAuthenticated && <HeaderComponent />}
      {isAuthenticated ? (
        <Box sx={{ display: 'flex', minHeight: 'calc(100vh - 64px)' }}>
          <ActionSidebar />
          <Box
            component="main"
            sx={{ flexGrow: 1, bgcolor: 'background.default' }}
          >
            {routes}
          </Box>
        </Box>
      ) : (
        routes
      )}
    </>
  )
}

function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Router basename="/raceday">
        <AuthProvider>
          <ClubProvider>
            <RiderProvider>
              <RaceProvider>
                <EntryProvider>
                  <AppRoutes />
                </EntryProvider>
              </RaceProvider>
            </RiderProvider>
          </ClubProvider>
        </AuthProvider>
      </Router>
    </ThemeProvider>
  )
}

export default App

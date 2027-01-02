import { createTheme } from '@mui/material/styles'

const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: 'rgb(232, 183, 48)',
      light: '#f3d879',
      dark: '#b98d14',
      contrastText: '#1f2937',
    },
    secondary: {
      main: '#1f2937',
      light: '#475569',
      dark: '#0f172a',
      contrastText: '#f8fafc',
    },
    background: {
      default: '#f8f7f2',
      paper: '#ffffff',
    },
    text: {
      primary: '#1f2937',
      secondary: '#475569',
    },
    success: {
      main: '#2e7d32',
    },
    warning: {
      main: '#f59e0b',
    },
    error: {
      main: '#d32f2f',
    },
  },
  shape: {
    borderRadius: 12,
  },
  typography: {
    fontFamily: 'Inter, "Segoe UI", sans-serif',
    h5: {
      fontWeight: 700,
    },
    h6: {
      fontWeight: 700,
    },
  },
  components: {
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundColor: 'rgb(232, 183, 48)',
          color: '#1f2937',
          boxShadow: '0 2px 10px rgba(31, 41, 55, 0.12)',
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          borderRadius: 10,
        },
        containedPrimary: {
          color: '#1f2937',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },
  },
})

export default theme

import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'

export default function App() {
  return (
    <main style={{ padding: '2rem', fontFamily: 'sans-serif' }}>
      <Typography variant="h4" component="h1" gutterBottom>
        Cabici Manage
      </Typography>
      <Typography variant="body1" paragraph>
        Phase 3 scaffold — the management SPA replacing the Django template
        views is built out in Phase 4.
      </Typography>
      <Button variant="contained" color="primary">
        MUI works
      </Button>
    </main>
  )
}

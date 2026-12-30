import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'

export default function App() {
  return (
    <main style={{ padding: '2rem', fontFamily: 'sans-serif' }}>
      <Typography variant="h4" component="h1" gutterBottom>
        Cabici Raceday
      </Typography>
      <Typography variant="body1" paragraph>
        Phase 3 placeholder — the production race-day app is vendored into this
        directory in Phase 4.7.
      </Typography>
      <Button variant="contained" color="primary">
        MUI works
      </Button>
    </main>
  )
}

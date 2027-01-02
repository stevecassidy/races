/**
 * LoginComponent - handles user authentication
 */

import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Container,
  Box,
  TextField,
  Button,
  Alert,
  Paper,
  Typography,
  CircularProgress,
  Stack,
} from '@mui/material'
import { useForm } from 'react-hook-form'
import { useAuth } from '../hooks/useContexts'

interface LoginFormInputs {
  email: string
  password: string
}

const LoginComponent: React.FC = () => {
  const navigate = useNavigate()
  const { login, loading, error } = useAuth()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormInputs>()
  const [submitError, setSubmitError] = useState<string | null>(null)

  const onSubmit = async (data: LoginFormInputs) => {
    setSubmitError(null)
    try {
      await login(data.email, data.password)
      navigate('/')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login failed'
      setSubmitError(message)
    }
  }

  return (
    <Container component="main" maxWidth="xs">
      <Box
        sx={{
          marginTop: 8,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        <Typography component="h1" variant="h4" sx={{ mb: 3 }}>
          Cabici Race Manager
        </Typography>
        <Paper elevation={3} sx={{ p: 4, width: '100%' }}>
          <Typography component="h2" variant="h5" align="center" sx={{ mb: 3 }}>
            Sign In
          </Typography>

          {(error || submitError) && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {submitError || error}
            </Alert>
          )}

          <form onSubmit={handleSubmit(onSubmit)}>
            <Stack spacing={2}>
              <TextField
                fullWidth
                label="Email"
                type="email"
                {...register('email', {
                  required: 'Email is required',
                  pattern: {
                    value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                    message: 'Invalid email address',
                  },
                })}
                error={!!errors.email}
                helperText={errors.email?.message}
                disabled={loading}
              />
              <TextField
                fullWidth
                label="Password"
                type="password"
                {...register('password', {
                  required: 'Password is required',
                  minLength: {
                    value: 1,
                    message: 'Password is required',
                  },
                })}
                error={!!errors.password}
                helperText={errors.password?.message}
                disabled={loading}
              />
              <Button
                type="submit"
                fullWidth
                variant="contained"
                sx={{ mt: 3 }}
                disabled={loading}
              >
                {loading ? (
                  <>
                    <CircularProgress size={24} sx={{ mr: 1 }} />
                    Signing in...
                  </>
                ) : (
                  'Sign In'
                )}
              </Button>
            </Stack>
          </form>
        </Paper>
      </Box>
    </Container>
  )
}

export default LoginComponent
